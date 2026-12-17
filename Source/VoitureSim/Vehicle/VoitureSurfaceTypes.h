// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "VoitureSurfaceTypes.generated.h"

/** Types de revêtement détectés sous le véhicule. */
UENUM(BlueprintType)
enum class EVoitureSurfaceType : uint8
{
	Unknown      UMETA(DisplayName = "Inconnu"),
	AsphaltDry   UMETA(DisplayName = "Asphalte sec"),
	AsphaltWet   UMETA(DisplayName = "Asphalte mouillé"),
	Gravel       UMETA(DisplayName = "Gravier"),
	Dirt         UMETA(DisplayName = "Terre"),
	Curb         UMETA(DisplayName = "Bord de trottoir")
};

/** Profil de comportement associé à un type de surface.
 *  Alimente l'audio (roulement, crissement), la caméra (vibrations) et la mise en page du gameplay. */
USTRUCT(BlueprintType)
struct FVoitureSurfaceProfile
{
	GENERATED_BODY()

	/** Multiplicateur d'adhérence appliqué au gameplay (la friction physique réelle vient
	 *  du PhysicalMaterial de la surface ; ce multiplicateur sert aux effets et ajustements). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface")
	float GripMultiplier = 1.0f;

	/** Intensité du bruit de roulement (0-1). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface")
	float RollNoiseIntensity = 0.5f;

	/** Intensité du crissement des pneus en glisse (0-1). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface")
	float TireSquealIntensity = 0.6f;

	/** Intensité des vibrations transmises au châssis / à la tête (0-1). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface")
	float ChassisVibrationIntensity = 0.3f;

	/** Surface mouillée : allonge les distances de freinage et atténue le crissement. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface")
	bool bWet = false;
};
