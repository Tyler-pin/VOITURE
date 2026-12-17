// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "Engine/DataAsset.h"
#include "EngineAudioComponent.generated.h"

class UAudioComponent;
class USoundBase;
class UVoitureVehicleMovementComponent;
class UVoitureSurfaceDetectionComponent;

/** Bibliothèque de sons du véhicule (5 couches mixées dynamiquement). */
UCLASS(BlueprintType)
class VOITURESIM_API UVoitureAudioLibrary : public UPrimaryDataAsset
{
	GENERATED_BODY()

public:
	/** Couche basse du moteur (fondations, bas-médiums) — boucle sans tempo. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Moteur")
	TObjectPtr<USoundBase> EngineLowRPM;

	/** Couche haute du moteur (harmoniques, admission) — boucle sans tempo. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Moteur")
	TObjectPtr<USoundBase> EngineHighRPM;

	/** Échappement : popps/décélérations et modulation selon la charge. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Moteur")
	TObjectPtr<USoundBase> Exhaust;

	/** Roulement : texture de surface (asphalte, gravier) pilotée en intensité. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Roues")
	TObjectPtr<USoundBase> TireRolling;

	/** Crissement des pneus en glisse/blocage. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Roues")
	TObjectPtr<USoundBase> TireSqueal;

	/** Bruit du vent aérodynamique à haute vitesse. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Aéro")
	TObjectPtr<USoundBase> Wind;
};

/**
 * Audio dynamique du véhicule, mixé "depuis l'habitacle".
 *
 * Cinq couches en boucle sont démarrées au début et pilotées chaque frame :
 *
 *   Moteur bas + haut : crossfade selon RPM normalisé, pitch suivant le régime réel,
 *                       volume suivant la charge (throttle) ;
 *   Échappement       : volume lié à la charge, pops simulés par variation de pitch au
 *                       lever de pied ;
 *   Roulement         : intensité du profil de surface détecté, atténué avec la vitesse ;
 *   Crissement        : glisse moyenne des roues × intensité de surface ;
 *   Vent              : vitesse (loi quadratique) jusqu'au sifflement à 150 km/h.
 *
 * L'atténuation d'habitacle est appliquée via un filtre passe-bas sur chaque composant
 * (verre ferme les aigus, plafonnier absorbe) — les mêmes sons joués à l'extérieur
 * (caméra cinéma optionnelle) n'auront pas ce filtre.
 */
UCLASS(ClassGroup = (VoitureSim), meta = (BlueprintSpawnableComponent))
class VOITURESIM_API UEngineAudioComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UEngineAudioComponent();

	/** Sons du véhicule (5 couches). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Audio|Sons")
	TObjectPtr<UVoitureAudioLibrary> Sounds;

	/** Composant de mouvement (auto-résolu si null). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Audio|Sources")
	TObjectPtr<UVoitureVehicleMovementComponent> Movement;

	/** Détection de surface (auto-résolue si null). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Audio|Sources")
	TObjectPtr<UVoitureSurfaceDetectionComponent> Surfaces;

	/** Fréquence du passe-bas habitacle à l'arrêt (Hz) : aigus étouffés par le vitrage. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Audio|Habitacle", meta = (ClampMin = "1000.0", ClampMax = "20000.0"))
	float CabinLowPassClosedHz = 4500.0f;

	/** Fréquence du passe-bas fenêtres ouvertes / caméra extérieure (Hz). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Audio|Habitacle", meta = (ClampMin = "5000.0", ClampMax = "22000.0"))
	float CabinLowPassOpenHz = 18000.0f;

	/** Vitesse (km/h) de mi-atténuation de l'habitacle (l'air du vent "ouvre" le son). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Audio|Habitacle")
	float SpeedHalfOpenKMH = 60.0f;

	/** Démarre les couches audio (appelé automatiquement). */
	UFUNCTION(BlueprintCallable, Category = "Audio")
	void StartEngine();

	/** Coupe toutes les couches (pause, menu). */
	UFUNCTION(BlueprintCallable, Category = "Audio")
	void StopEngine();

	/** true si les fenêtres sont "ouvertes" (moins de filtrage habitacle). */
	UFUNCTION(BlueprintCallable, Category = "Audio|Habitacle")
	void SetWindowsOpen(bool bOpen) { bWindowsOpen = bOpen; }

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

protected:
	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;

private:
	/** Crée une couche audio en boucle à partir d'un son (null-safe). */
	UAudioComponent* SpawnLayer(USoundBase* Sound, FName Name, bool bApplyCabinFilter);

	/** Mise à jour d'une couche moteur (crossfade bas/haut + pitch RPM). */
	void UpdateEngineLayers(float DeltaTime);

	/** Mise à jour des couches roulement / crissement / vent. */
	void UpdateEnvironmentLayers(float DeltaTime);

	/** Applique le filtre d'habitacle à une couche (lissé). */
	void ApplyCabinFilter(UAudioComponent* Layer, float DeltaTime);

	UPROPERTY()
	TObjectPtr<UAudioComponent> EngineLowLayer;

	UPROPERTY()
	TObjectPtr<UAudioComponent> EngineHighLayer;

	UPROPERTY()
	TObjectPtr<UAudioComponent> ExhaustLayer;

	UPROPERTY()
	TObjectPtr<UAudioComponent> RollingLayer;

	UPROPERTY()
	TObjectPtr<UAudioComponent> SquealLayer;

	UPROPERTY()
	TObjectPtr<UAudioComponent> WindLayer;

	bool bWindowsOpen = false;
	bool bEngineStarted = false;

	/** Cache du dernier facteur d'ouverture pour lisser le filtre (pas de "pompage"). */
	float CurrentCabinOpenness = 0.0f;

	/** Relais pour la liaison du délégué ABS du composant de mouvement. */
	UFUNCTION()
	void OnABSStateChangedInternal(bool bActive);
};
