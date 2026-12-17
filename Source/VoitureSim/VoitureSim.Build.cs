// Copyright (c) 2025 VoitureSim. Tous droits réservés.

using UnrealBuildTool;

public class VoitureSim : ModuleRules
{
	public VoitureSim(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		// Physique véhicules Chaos : modèle de roue/suspension natif du moteur.
		PrivateDependencyModuleNames.AddRange(new string[]
		{
			"Core",
			"CoreUObject",
			"Engine",
			"InputCore",
			"EnhancedInput",
			"ChaosVehicles",
			"PhysicsCore",
			"Chaos",
			"Niagara",
			"AudioMixer",
			"MetaSound",
			"PlanarReflection",
			"UMG"
		});
	}
}
