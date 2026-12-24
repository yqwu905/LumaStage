using UnrealBuildTool;
public class LumaStageUE : ModuleRules
{
    public LumaStageUE(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new string[]{"Core","CoreUObject","Engine","CinematicCamera","Json","JsonUtilities","RHI","RenderCore","glTFRuntime","ImageCore","ImageWrapper"});
        PrivateDependencyModuleNames.AddRange(new string[]{"Slate","SlateCore","ApplicationCore","Projects"});
    }
}
