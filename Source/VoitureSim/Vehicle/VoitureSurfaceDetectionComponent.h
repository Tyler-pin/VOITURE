// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "VoitureSurfaceTypes.h"
#include "VoitureSurfaceDetectionComponent.generated.h"

class APhysicalMaterial;

/**
 * Détecte le revêtement sous chaque roue par raycast vertical et convertit le
 * PhysicalMaterial touché en profil de surface (adhérence, bruit, vibration).
 *
 * Les rayons partent des emplacements de roues (sockets "Wheel_<Index>" sur le maillage
 * du châssis, ou positions calculées si absents) et descendent de la hauteur de suspension.
 */
UCLASS(ClassGroup = (VoitureSim), meta = (BlueprintSpawnableComponent))
class VOITURESIM_API UVoitureSurfaceDetectionComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UVoitureSurfaceDetectionComponent();

	/** Trace channel utilisé pour sonder le sol (un canal custom "Road" évite de toucher le véhicule). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface|Detection")
	TEnumAsByte<ECollisionChannel> RoadTraceChannel = ECC_WorldStatic;

	/** Hauteur de sonde au-dessus de la roue (doit couvrir la débattement de suspension + garde au sol). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface|Detection", meta = (ClampMin = "10.0"))
	float ProbeHeight = 120.0f;

	/** Distance maximale du raycast sous la roue. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface|Detection", meta = (ClampMin = "10.0"))
	float ProbeDepth = 300.0f;

	/** Nombre de roues sondées (correspond au setup des roues Chaos). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface|Detection", meta = (ClampMin = "1", ClampMax = "8"))
	int32 WheelCount = 4;

	/** Association PhysicalMaterial → type de surface.
	 *  Définir ici, pour chaque PhysicalMaterial posé sur la route/le décor, le type correspondant. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface|Detection")
	TMap<TObjectPtr<UPhysicalMaterial>, EVoitureSurfaceType> MaterialToSurface;

	/** Profil par type de surface (adhérence, bruit, vibration). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface|Profiles")
	TMap<EVoitureSurfaceType, FVoitureSurfaceProfile> SurfaceProfiles;

	/** Tick once per second (l'audio/caméra lissent eux-mêmes) ; false = chaque frame. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Surface|Detection")
	bool bTickEveryFrame = true;

	/** Type de surface dominant sous le véhicule (majoritaire parmi les roues en contact). */
	UFUNCTION(BlueprintPure, Category = "Surface")
	EVoitureSurfaceType GetDominantSurface() const { return DominantSurface; }

	/** Profil de surface dominant (défini par défaut si absent de la map). */
	UFUNCTION(BlueprintPure, Category = "Surface")
	const FVoitureSurfaceProfile& GetDominantProfile() const;

	/** Type de surface sous une roue donnée. */
	UFUNCTION(BlueprintPure, Category = "Surface")
	EVoitureSurfaceType GetSurfaceAtWheel(int32 WheelIndex) const;

	/** Fraction de roues sur surface mouillée (0-1), utilisée pour l'adhérence progressive. */
	UFUNCTION(BlueprintPure, Category = "Surface")
	float GetWetFraction() const { return WetFraction; }

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

protected:
	virtual void BeginPlay() override;

private:
	/** Résout le socket/point de sonde d'une roue en espace monde. */
	bool GetWheelProbeStart(int32 WheelIndex, FVector& OutStart, FVector& OutDown) const;

	/** Convertit un PhysicalMaterial touché en type de surface (nom de surface logique en secours). */
	EVoitureSurfaceType ResolveSurface(const FHitResult& Hit) const;

	UPROPERTY()
	EVoitureSurfaceType DominantSurface = EVoitureSurfaceType::AsphaltDry;

	UPROPERTY()
	TArray<EVoitureSurfaceType> WheelSurfaces;

	float WetFraction = 0.0f;

	/** Cache de résolution PhysicalMaterial → type (évite les lookups de map par roue à chaque tick). */
	TMap<TWeakObjectPtr<const UPhysicalMaterial>, EVoitureSurfaceType> MaterialResolveCache;
};
