using UnrealBuildTool;
using System.Collections.Generic;
public class LumaStageUETarget : TargetRules
{
    public LumaStageUETarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("LumaStageUE");
    }
}
