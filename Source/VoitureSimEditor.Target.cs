// Copyright (c) 2025 VoitureSim. Tous droits réservés.

using UnrealBuildTool;
using System.Collections.Generic;

public class VoitureSimEditorTarget : TargetRules
{
	public VoitureSimEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.V5;
		IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_4;
		ExtraModuleNames.Add("VoitureSim");
	}
}
