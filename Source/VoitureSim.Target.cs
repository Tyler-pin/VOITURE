// Copyright (c) 2025 VoitureSim. Tous droits réservés.

using UnrealBuildTool;
using System.Collections.Generic;

public class VoitureSimTarget : TargetRules
{
	public VoitureSimTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.V5;
		IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_4;
		ExtraModuleNames.Add("VoitureSim");
	}
}
