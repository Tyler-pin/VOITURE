// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "Camera/CameraComponent.h"
#include "VoitureSurfaceTypes.h"
#include "CockpitCameraComponent.generated.h"

class UVoitureVehicleMovementComponent;
class UVoitureSurfaceDetectionComponent;

/**
 * Caméra première personne "yeux du conducteur".
 *
 * Simule la tête d'un conducteur attachée au châssis par un ressort amorti :
 *  - inertie longitudinale (la tête part en avant au freinage, en arrière à l'accélération) ;
 *  - inclinaison latérale et tangage sous les forces G en virage ;
 *  - micro-vibrations procédurales (régime moteur + revêtement de la route) ;
 *  - sursaut de tête au passage des rapports ;
 *  - FOV qui s'ouvre légèrement avec la vitesse (sensation de vélocité).
 */
UCLASS(ClassGroup = (VoitureSim), meta = (BlueprintSpawnableComponent))
class VOITURESIM_API UCockpitCameraComponent : public UCameraComponent
{
	GENERATED_BODY()

public:
	UCockpitCameraComponent();

	// ------------------------------------------------------------ Réglages
	/** Tangage max de la tête (deg) au freinage/accélération, atteint à MaxGForPitch G. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Inertie", meta = (ClampMin = "0.0", ClampMax = "15.0"))
	float MaxPitchDeg = 4.0f;

	/** Roulis max de la tête (deg) dans les virages. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Inertie", meta = (ClampMin = "0.0", ClampMax = "15.0"))
	float MaxRollDeg = 3.0f;

	/** Décalage latéral max de la tête (cm) dans les virages. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Inertie", meta = (ClampMin = "0.0", ClampMax = "20.0"))
	float MaxLateralOffset = 5.0f;

	/** Accélération (G) pour atteindre les amplitudes max. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Inertie", meta = (ClampMin = "0.2", ClampMax = "3.0"))
	float MaxGForce = 0.8f;

	/** Raideur du "cou" : fréquence propre du ressort tête (Hz). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Inertie", meta = (ClampMin = "0.5", ClampMax = "8.0"))
	float NeckStiffnessHz = 2.5f;

	/** Amortissement du cou (1 = critique, <1 = oscille, >1 = lent). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Inertie")
	float NeckDamping = 0.85f;

	// ---------------------------------------------------------- Vibrations
	/** Amplitude des vibrations châssis (deg) sur asphalte sec à bas régime. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Vibrations")
	float BaseVibrationDeg = 0.08f;

	/** Amplitude max (deg) sur revêtement dégradé à haut régime. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Vibrations")
	float MaxVibrationDeg = 0.6f;

	/** Échelle spatiale du bruit de Perlin (plus grand = vibrations plus lentes). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Vibrations")
	float VibrationNoiseScale = 55.0f;

	// -------------------------------------------------------------- Divers
	/** Sursaut de tête (deg) appliqué à chaque passage de rapport, amorti sur ~0,4 s. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Divers")
	float GearShiftJerkDeg = 1.2f;

	/** Ouverture du FOV (deg) entre l'arrêt et SpeedFOVKMH. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Divers")
	float MaxFOVIncrease = 5.0f;

	/** Vitesse (km/h) à laquelle le FOV atteint son ouverture max. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Divers")
	float SpeedFOVKMH = 160.0f;

	/** Délai d'atténuation du sursaut après passage de rapport (s). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Divers")
	float GearJerkDecaySeconds = 0.4f;

	/** Fournit RPM, vitesse, commandes (auto-résolu sur le propriétaire si null). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Sources")
	TObjectPtr<UVoitureVehicleMovementComponent> Movement;

	/** Fournit le profil de surface (vibrations selon revêtement, wet fraction). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Caméra|Sources")
	TObjectPtr<UVoitureSurfaceDetectionComponent> Surfaces;

	/** Déclenché par le véhicule au changement de rapport : sursaut de tête. */
	void NotifyGearShift(int32 Direction);

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

protected:
	virtual void BeginPlay() override;

private:
	/** Intègre le ressort tête amorti vers une cible (un axe). */
	float SpringToward(float Current, float CurrentVelocity, float Target, float DeltaTime, float& OutVelocity) const;

	// État du ressort "tête" (position et vitesse par axe, en espace local véhicule).
	FVector HeadOffset = FVector::ZeroVector;
	FVector HeadOffsetVelocity = FVector::ZeroVector;
	FRotator HeadRotation = FRotator::ZeroRotator;
	FVector HeadRotationVelocity = FVector::ZeroVector;

	float GearJerkTimer = 0.0f;
	float GearJerkDirection = 1.0f;
	FVector LastVelocity = FVector::ZeroVector;

	/** Matériau des yeux virtuels : bruit Perlin dé-phasé par axe pour éviter le motif synchronisé. */
	float NoisePhase = 0.0f;

	/** Relais pour la liaison du délégué OnGearChanged du composant de mouvement. */
	UFUNCTION()
	void OnGearChangedInternal(int32 NewGear, int32 OldGear);
};
