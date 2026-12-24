#include "LumaBridgeActor.h"
#include "CineCameraActor.h"
#include "CineCameraComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/RectLight.h"
#include "Engine/SpotLight.h"
#include "Engine/SkyLight.h"
#include "Components/RectLightComponent.h"
#include "Components/SpotLightComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "GameFramework/GameUserSettings.h"
#include "GameFramework/PlayerController.h"
#include "HAL/FileManager.h"
#include "HAL/IConsoleManager.h"
#include "HAL/PlatformTime.h"
#include "Misc/CoreDelegates.h"
#include "Misc/CommandLine.h"
#include "Misc/EngineVersion.h"
#include "Misc/FileHelper.h"
#include "Misc/Parse.h"
#include "Misc/Paths.h"
#include "Kismet/KismetRenderingLibrary.h"
#include "ImageUtils.h"
#include "UnrealClient.h"
#include "RHI.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Dom/JsonObject.h"
#include "glTFRuntimeAssetActor.h"
#include "glTFRuntimeFunctionLibrary.h"
#include "glTFRuntimeParser.h"

namespace {
bool Hex(const FString& S,int32 Length)
{
 if(S.Len()!=Length)return false;
 for(TCHAR C:S)if(!FChar::IsHexDigit(C))return false;
 return true;
}
bool JobName(const FString& S)
{
 return S.Len()==36&&S[8]=='-'&&S[13]=='-'&&S[18]=='-'&&S[23]=='-'&&Hex(S.Replace(TEXT("-"),TEXT("")),32);
}
bool Number(const TSharedPtr<FJsonObject>& O,const TCHAR* Key,double Min,double Max,double& Out)
{
 return O.IsValid()&&O->TryGetNumberField(Key,Out)&&FMath::IsFinite(Out)&&Out>=Min&&Out<=Max;
}
TSharedPtr<FJsonObject> Object(const TSharedPtr<FJsonObject>& O,const TCHAR* Key)
{
 const TSharedPtr<FJsonObject>* P=nullptr;
 return O.IsValid()&&O->TryGetObjectField(Key,P)&&P?*P:nullptr;
}
bool Vec(const TSharedPtr<FJsonObject>& O,const TCHAR* Key,FVector& Out)
{
 const TArray<TSharedPtr<FJsonValue>>* A=nullptr;
 if(!O.IsValid()||!O->TryGetArrayField(Key,A)||!A||A->Num()!=3)return false;
 double D[3];
 for(int32 I=0;I<3;++I)if(!(*A)[I].IsValid()||!(*A)[I]->TryGetNumber(D[I])||!FMath::IsFinite(D[I])||FMath::Abs(D[I])>100)return false;
 // Same basis and scaling used by the pinned glTFRuntime importer.
 FglTFRuntimeConfig C; Out=C.GetMatrix().TransformPosition(FVector(D[0],D[1],D[2]))*C.SceneScale;
 return true;
}
bool WriteAtomic(const FString& File,const FString& Contents)
{
 const FString Tmp=File+TEXT(".tmp");
 return FFileHelper::SaveStringToFile(Contents,*Tmp,FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM)&&IFileManager::Get().Move(*File,*Tmp,true,true);
}
void SetCVar(const TCHAR* Key,int32 V)
{
 if(IConsoleVariable* C=IConsoleManager::Get().FindConsoleVariable(Key))C->Set(V,ECVF_SetByCode);
}
}
ALumaBridgeGameMode::ALumaBridgeGameMode()
{
 DefaultPawnClass=nullptr; HUDClass=nullptr;
}
void ALumaBridgeGameMode::StartPlay()
{
 Super::StartPlay();
 GetWorld()->SpawnActor<ALumaBridgeActor>();
}
ALumaBridgeActor::ALumaBridgeActor()
{
 PrimaryActorTick.bCanEverTick=true;
}
void ALumaBridgeActor::BeginPlay()
{
 Super::BeginPlay();
 if(!FParse::Value(FCommandLine::Get(),TEXT("LumaBridgeDir="),Root)||Root.IsEmpty())
 { UE_LOG(LogTemp,Error,TEXT("Missing LumaBridgeDir")); SetActorTickEnabled(false); return; }
 Root=FPaths::ConvertRelativePathToFull(Root);FPaths::NormalizeDirectoryName(Root);
 Camera=GetWorld()->SpawnActor<ACineCameraActor>();
 if(APlayerController* PC=GetWorld()->GetFirstPlayerController())PC->SetViewTarget(Camera);
 FrameHook=FCoreDelegates::OnEndFrame.AddUObject(this,&ALumaBridgeActor::FinishFrame);
 SetCVar(TEXT("r.ScreenPercentage"),100); SetCVar(TEXT("r.MotionBlurQuality"),0);
 SetCVar(TEXT("r.BloomQuality"),0); SetCVar(TEXT("r.HDR.EnableHDROutput"),0);
}
void ALumaBridgeActor::EndPlay(const EEndPlayReason::Type Reason)
{
 FCoreDelegates::OnEndFrame.Remove(FrameHook);
 Super::EndPlay(Reason);
}
void ALumaBridgeActor::Tick(float DeltaSeconds)
{
 Super::Tick(DeltaSeconds);
 if(!ActiveJob.IsEmpty())
 {
  if(FPlatformTime::Seconds()-StartSeconds>280.0)Reply(false,TEXT("Viewport render timed out"));
  return;
 }
 if(FPlatformTime::Seconds()>=NextPoll){NextPoll=FPlatformTime::Seconds()+.15;ScanJobs();}
}
void ALumaBridgeActor::ScanJobs()
{
 if(Root.IsEmpty())return;
 TArray<FString> Names;
 IFileManager::Get().FindFiles(Names,*FPaths::Combine(Root,TEXT("jobs"),TEXT("*")),false,true);
 Names.Sort();
 for(const FString& Name:Names)
 {
  if(!JobName(Name))continue;
  const FString Dir=FPaths::Combine(Root,TEXT("jobs"),Name);
  if(!IFileManager::Get().FileExists(*FPaths::Combine(Dir,TEXT("ready")))||
     IFileManager::Get().FileExists(*FPaths::Combine(Dir,TEXT("result.json"))))continue;
  ActiveJob=Dir;JobId=Name;StartSeconds=FPlatformTime::Seconds();StableFrames=0;
  FString Text,Error;
  TSharedPtr<FJsonObject> Object;
  const FString Req=FPaths::Combine(Dir,TEXT("request.json"));
  if(IFileManager::Get().FileSize(*Req)>1024*1024||!FFileHelper::LoadFileToString(Text,*Req)||
     !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text),Object)||
     !ApplyRequest(Object,Error))
   Reply(false,Error.IsEmpty()?TEXT("Invalid render request"):Error);
  return;
 }
}
bool ALumaBridgeActor::LoadAsset(const FString& Hash,TObjectPtr<AglTFRuntimeAssetActor>& Actor,FString& CurrentHash,FString& Error)
{
 if(!Hex(Hash,64)){Error=TEXT("Invalid model hash");return false;}
 if(Actor&&CurrentHash==Hash)return true;
 const FString File=FPaths::Combine(Root,TEXT("assets"),Hash+TEXT(".glb"));
 const int64 Size=IFileManager::Get().FileSize(*File);
 if(Size<20||Size>256ll*1024*1024){Error=TEXT("Invalid model file size");return false;}
 FglTFRuntimeConfig Config;Config.bAllowExternalFiles=false;Config.bNoArchive=true;
 UglTFRuntimeAsset* Asset=UglTFRuntimeFunctionLibrary::glTFLoadAssetFromFilename(File,false,Config);
 if(!Asset){Error=TEXT("glTFRuntime failed to load model");return false;}
 const FTransform At=FTransform::Identity;
 auto* New=GetWorld()->SpawnActorDeferred<AglTFRuntimeAssetActor>(AglTFRuntimeAssetActor::StaticClass(),At);
 if(!New){Error=TEXT("Unable to create runtime mesh actor");return false;}
 New->Asset=Asset;New->bAllowCameras=false;New->bAllowLights=false;
 New->bAllowNodeAnimations=false;New->bAllowSkeletalAnimations=false;New->bAutoPlayAnimations=false;
 New->StaticMeshConfig.bBuildLumenCards=true;
 New->FinishSpawning(At);
 TArray<UStaticMeshComponent*> Meshes;New->GetComponents(Meshes);
 int32 Count=0;
 for(UStaticMeshComponent* C:Meshes)if(C&&C->GetStaticMesh())
 {C->SetCastShadow(!C->GetName().StartsWith(TEXT("NOCAST_")));C->SetCollisionEnabled(ECollisionEnabled::NoCollision);++Count;}
 if(Count==0){New->Destroy();Error=TEXT("GLB produced no renderable static meshes");return false;}
 if(Actor)Actor->Destroy();Actor=New;CurrentHash=Hash;return true;
}
bool ALumaBridgeActor::ApplyRequest(const TSharedPtr<FJsonObject>& O,FString& Error)
{
 auto* View=GEngine?GEngine->GameViewport:nullptr;
 if(!View||!View->Viewport||!Camera){Error=TEXT("Game viewport not ready");return false;}
 double Version,SPP,W,H;
 FString IncomingId;
 if(!Number(O,TEXT("version"),1,1,Version)||!O->TryGetStringField(TEXT("id"),IncomingId)||IncomingId!=JobId||
    !O->TryGetStringField(TEXT("mode"),Mode)||(Mode!=TEXT("lumen")&&Mode!=TEXT("path"))||
    !Number(O,TEXT("samples"),1,256,SPP)){Error=TEXT("Invalid mode or job");return false;}
 const auto Output=Object(O,TEXT("output")),Cam=Object(O,TEXT("camera")),Room=Object(O,TEXT("room")),Assets=Object(O,TEXT("assets"));
 if(!Number(Output,TEXT("rawWidth"),100,3750,W)||!Number(Output,TEXT("rawHeight"),100,3750,H)){Error=TEXT("Invalid resolution");return false;}
 Width=(int32)W;Height=(int32)H;Samples=(int32)SPP;
 if(!GRHISupportsRayTracing||!GRHISupportsRayTracingShaders){Error=TEXT("DXR hardware ray-tracing shaders unavailable; no substitute frame generated");return false;}
 const auto* RT=IConsoleManager::Get().FindConsoleVariable(TEXT("r.RayTracing"));
 if(!RT||RT->GetInt()!=1){Error=TEXT("Project ray tracing is not enabled");return false;}
 FString AH,EH;
 if(!Assets.IsValid()||!Assets->TryGetStringField(TEXT("avatar"),AH)||!Assets->TryGetStringField(TEXT("environment"),EH)||
    !LoadAsset(AH,Avatar,AvatarHash,Error)||!LoadAsset(EH,Environment,EnvironmentHash,Error))return false;
 FVector P,T;double Roll,MM,Aperture,Focus,SW,SH,EV,Ambient;
 if(!Vec(Cam,TEXT("p"),P)||!Vec(Cam,TEXT("t"),T)||(P-T).Size()<.1||
    !Number(Cam,TEXT("roll"),-360,360,Roll)||!Number(Cam,TEXT("mm"),1,5000,MM)||!Number(Cam,TEXT("aperture"),.1,200,Aperture)||
    !Number(Cam,TEXT("focusM"),.001,500,Focus)||!Number(Cam,TEXT("filmbackWidth"),1,100,SW)||!Number(Cam,TEXT("filmbackHeight"),1,100,SH)||
    !Number(Room,TEXT("ev"),-8,8,EV)||!Number(Room,TEXT("ambient"),0,5,Ambient)){Error=TEXT("Invalid camera or room");return false;}
 Camera->SetActorLocationAndRotation(P,(T-P).Rotation());
 Camera->AddActorLocalRotation(FRotator(0,0,(float)-Roll));
 auto* C=Camera->GetCineCameraComponent();
 FCameraLensSettings Lens=C->LensSettings;Lens.MinFocalLength=1;Lens.MaxFocalLength=5000;Lens.MinFStop=.1f;Lens.MaxFStop=200;C->SetLensSettings(Lens);
 FCameraFilmbackSettings Film;Film.SensorWidth=(float)SW;Film.SensorHeight=(float)SH;C->SetFilmback(Film);
 C->SetCurrentFocalLength((float)MM);C->SetCurrentAperture((float)Aperture);
 FCameraFocusSettings FocusSettings;FocusSettings.FocusMethod=ECameraFocusMethod::Manual;FocusSettings.ManualFocusDistance=(float)(Focus*100);C->SetFocusSettings(FocusSettings);
 C->bConstrainAspectRatio=false; C->PostProcessBlendWeight=1;
 auto& PP=C->PostProcessSettings;
 PP.bOverride_AutoExposureMethod=true;PP.AutoExposureMethod=EAutoExposureMethod::AEM_Manual;
 PP.bOverride_AutoExposureBias=true;PP.AutoExposureBias=(float)EV;
 PP.bOverride_AutoExposureApplyPhysicalCameraExposure=true;PP.AutoExposureApplyPhysicalCameraExposure=false;
 PP.bOverride_MotionBlurAmount=true;PP.MotionBlurAmount=0;
 PP.bOverride_BloomIntensity=true;PP.BloomIntensity=0;
 PP.bOverride_PathTracingSamplesPerPixel=true;PP.PathTracingSamplesPerPixel=Samples;
 PP.bOverride_PathTracingMaxBounces=true;PP.PathTracingMaxBounces=8;
 // Import original geometry and approximate the softbox power as lumens.
 // This conversion is a calibration starting point, not measured photometry.
 for(const auto& L:Lights)if(L)L->Destroy();Lights.Reset();
 const TArray<TSharedPtr<FJsonValue>>* List=nullptr;
 if(!O->TryGetArrayField(TEXT("lights"),List)||!List||List->Num()>5){Error=TEXT("Invalid light list");return false;}
 for(const auto& V:*List)
 {
  const auto L=V->AsObject();FVector LP,LT;FString Shape;double Power,Temp,LW,LH,Beam,LR,Transmission;
  if(!L.IsValid()||!Vec(L,TEXT("p"),LP)||!Vec(L,TEXT("t"),LT)||!L->TryGetStringField(TEXT("shape"),Shape)||
     !Number(L,TEXT("power"),0,2000,Power)||!Number(L,TEXT("temp"),1000,16000,Temp)||!Number(L,TEXT("w"),1,400,LW)||!Number(L,TEXT("h"),1,400,LH)||
     !Number(L,TEXT("beam"),1,89,Beam)||!Number(L,TEXT("roll"),-360,360,LR)||!Number(L,TEXT("transmission"),0,1,Transmission)){Error=TEXT("Invalid light");return false;}
  if(Power<=0)continue;
  const FRotator Rot=(LT-LP).Rotation();const float Lumens=(float)(Power*10*Transmission);
  if(Shape==TEXT("bare"))
  {
   auto* A=GetWorld()->SpawnActor<ASpotLight>(LP,Rot);if(!A){Error=TEXT("Light spawn failed");return false;}
   auto* LC=Cast<USpotLightComponent>(A->GetLightComponent());if(!LC){A->Destroy();Error=TEXT("Light type failed");return false;}
   LC->SetMobility(EComponentMobility::Movable);LC->SetIntensityUnits(ELightUnits::Lumens);LC->SetIntensity(Lumens);LC->SetUseTemperature(true);LC->SetTemperature((float)Temp);
   LC->SetSourceRadius((float)LW*.5f);LC->SetOuterConeAngle((float)Beam);LC->SetInnerConeAngle((float)Beam*.55f);LC->SetAttenuationRadius(4000);Lights.Add(A);
  }
  else
  {
   auto* A=GetWorld()->SpawnActor<ARectLight>(LP,Rot);if(!A){Error=TEXT("Light spawn failed");return false;}
   A->AddActorLocalRotation(FRotator(0,0,(float)-LR));
   auto* LC=Cast<URectLightComponent>(A->GetLightComponent());if(!LC){A->Destroy();Error=TEXT("Light type failed");return false;}
   LC->SetMobility(EComponentMobility::Movable);LC->SetIntensityUnits(ELightUnits::Lumens);LC->SetIntensity(Lumens);LC->SetUseTemperature(true);LC->SetTemperature((float)Temp);
   LC->SetSourceWidth((float)LW);LC->SetSourceHeight((float)LH);LC->SetBarnDoorAngle((float)Beam);LC->SetBarnDoorLength(20);LC->SetAttenuationRadius(4000);Lights.Add(A);
  }
 }
 // A broad fill is represented by a Skylight. Its captured irradiance must be
 // calibrated against real reference scenes before calling the output photometric.
 if(!FillSky){FillSky=GetWorld()->SpawnActor<ASkyLight>();FillSky->GetLightComponent()->SetMobility(EComponentMobility::Movable);}
 FillSky->GetLightComponent()->SetIntensity((float)Ambient);FillSky->GetLightComponent()->RecaptureSky();
 if(APlayerController* PC=GetWorld()->GetFirstPlayerController())PC->SetViewTarget(Camera);
 if(auto* Settings=GEngine->GetGameUserSettings()){
  Settings->SetFullscreenMode(EWindowMode::Windowed);
  Settings->SetScreenResolution(FIntPoint(Width,Height));
  Settings->ApplyResolutionSettings(false);
 }
 UKismetRenderingLibrary::EnablePathTracing(Mode==TEXT("path"));
 SetCVar(TEXT("r.Lumen.HardwareRayTracing"),1);
 StableFrames=0;StartSeconds=FPlatformTime::Seconds();
 return true;
}
void ALumaBridgeActor::FinishFrame()
{
 if(ActiveJob.IsEmpty()||Width<=0||Height<=0)return;
 auto* View=GEngine?GEngine->GameViewport:nullptr;
 if(!View||!View->Viewport)return;
 auto* VP=View->Viewport;
 if(VP->GetSizeXY()!=FIntPoint(Width,Height)){StableFrames=0;return;}
 const bool bPath=View->EngineShowFlags.GetPathTracing();
 if(bPath!=(Mode==TEXT("path"))){Reply(false,TEXT("Requested path tracing flag is not active"));return;}
 if(Mode==TEXT("lumen")){
  const auto* GI=IConsoleManager::Get().FindConsoleVariable(TEXT("r.DynamicGlobalIlluminationMethod"));
  const auto* HW=IConsoleManager::Get().FindConsoleVariable(TEXT("r.Lumen.HardwareRayTracing"));
  if(!GI||GI->GetInt()!=1||!HW||HW->GetInt()!=1||!View->EngineShowFlags.GetLumenGlobalIllumination()){
   Reply(false,TEXT("Lumen engine flags not enabled"));return;
  }
 }
 // Accumulation is progressive. Wait stable viewport frames; actual per-pixel
 // convergence is a separate Windows GPU acceptance measurement.
 const int32 WaitFrames=Mode==TEXT("path")?Samples+12:32;
 if(++StableFrames<WaitFrames)return;
 TArray<FColor> Pixels;
 if(!VP->ReadPixels(Pixels)||Pixels.Num()!=Width*Height){Reply(false,TEXT("Cannot read game viewport"));return;}
 bool bVaried=false;
 for(auto& P:Pixels){if(P.R!=Pixels[0].R||P.G!=Pixels[0].G||P.B!=Pixels[0].B)bVaried=true;P.A=255;}
 if(!bVaried){Reply(false,TEXT("Uniform viewport image rejected"));return;}
 TArray64<uint8> PNG;
 FImageUtils::PNGCompressImageArray(Width,Height,TArrayView64<const FColor>(Pixels.GetData(),Pixels.Num()),PNG);
 const FString Image=FPaths::Combine(ActiveJob,TEXT("render.png"));
 if(PNG.IsEmpty()||!FFileHelper::SaveArrayToFile(PNG,*Image)){Reply(false,TEXT("Cannot write PNG"));return;}
 Reply(true,FString());
}
void ALumaBridgeActor::Reply(bool bOk,const FString& Error)
{
 auto D=MakeShared<FJsonObject>();D->SetStringField(TEXT("id"),JobId);
 D->SetBoolField(TEXT("ok"),bOk);D->SetStringField(TEXT("runtime"),TEXT("unreal"));D->SetStringField(TEXT("mode"),Mode);
 D->SetStringField(TEXT("engineVersion"),FEngineVersion::Current().ToString());
 D->SetNumberField(TEXT("requestedSamples"),Samples);D->SetNumberField(TEXT("stableFrames"),StableFrames);
 D->SetNumberField(TEXT("width"),Width);D->SetNumberField(TEXT("height"),Height);
 D->SetNumberField(TEXT("elapsedSeconds"),FPlatformTime::Seconds()-StartSeconds);
 if(!bOk)D->SetStringField(TEXT("error"),Error);
 FString Json;FJsonSerializer::Serialize(D,TJsonWriterFactory<>::Create(&Json));
 WriteAtomic(FPaths::Combine(ActiveJob,TEXT("result.json")),Json);
 ActiveJob.Reset();JobId.Reset();Width=Height=StableFrames=0;
}
