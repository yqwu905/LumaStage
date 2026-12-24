#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "GameFramework/GameModeBase.h"
#include "LumaBridgeActor.generated.h"

class ACineCameraActor;
class AglTFRuntimeAssetActor;
class ALight;
class ASkyLight;
class FJsonObject;

UCLASS()
class LUMASTAGEUE_API ALumaBridgeActor : public AActor
{
 GENERATED_BODY()
public:
 ALumaBridgeActor();
 virtual void BeginPlay() override;
 virtual void Tick(float DeltaSeconds) override;
 virtual void EndPlay(const EEndPlayReason::Type Reason) override;
private:
 FString Root,ActiveJob,JobId,Mode,AvatarHash,EnvironmentHash;
 int32 Width=0,Height=0,Samples=0,StableFrames=0;
 double StartSeconds=0,NextPoll=0;
 FDelegateHandle FrameHook;
 UPROPERTY() TObjectPtr<ACineCameraActor> Camera;
 UPROPERTY() TObjectPtr<AglTFRuntimeAssetActor> Avatar;
 UPROPERTY() TObjectPtr<AglTFRuntimeAssetActor> Environment;
 UPROPERTY() TObjectPtr<ASkyLight> FillSky;
 UPROPERTY() TArray<TObjectPtr<ALight>> Lights;
 void ScanJobs();
 bool ApplyRequest(const TSharedPtr<FJsonObject>& Request,FString& Error);
 bool LoadAsset(const FString& Hash,TObjectPtr<AglTFRuntimeAssetActor>& Actor,FString& CurrentHash,FString& Error);
 void FinishFrame();
 void Reply(bool bOk,const FString& Error);
};

UCLASS()
class LUMASTAGEUE_API ALumaBridgeGameMode : public AGameModeBase
{
 GENERATED_BODY()
public:
 ALumaBridgeGameMode();
 virtual void StartPlay() override;
};
