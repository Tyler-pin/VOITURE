// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "ChaosWheeledVehicleMovementComponent.h"
#include "VoitureVehicleMovementComponent.generated.h"

/**
 * Composant de mouvement véhicule réaliste construit sur Chaos.
 *
 * Apports par rapport au composant moteur brut :
 *  - courbe de couple moteur éditable (Nm en fonction du RPM) injectée dans le setup Chaos ;
 *  - boîte de vitesses manuelle (H-patte logique) ou automatique commutable en jeu ;
 *  - ABS : modulation du freinage quand une roue se verrouille (vitesse de roue ≈ 0
 *    alors que le véhicule roule) ;
 *  - télémétrie lissée pour l'audio, le tableau de bord et la caméra
 *    (RPM normalisé, glisse moyenne des roues, facteur ABS).
 *
 * Le transfert de masse, la suspension indépendante et la friction pneu/sol par
 * PhysicalMaterial sont gérés nativement par Chaos (voir Docs/01_SETUP_SCENE.md).
 */
UCLASS(ClassGroup = (VoitureSim), meta = (BlueprintSpawnableComponent))
class VOITURESIM_API UVoitureVehicleMovementComponent : public UChaosWheeledVehicleMovementComponent
{
	GENERATED_BODY()

public:
	UVoitureVehicleMovementComponent();

	// ---------------------------------------------------------------- Moteur
	/** Courbe de couple moteur : couple (Nm) en fonction du régime (RPM).
	 *  Exemple atmosphérique : 180 Nm @ 1000, 320 Nm @ 3000, 350 Nm @ 4700, 300 Nm @ 6800. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Voiture|Moteur")
	FRuntimeFloatCurve EngineTorqueCurve;

	/** Régime de coupure (rupteur) en RPM. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Voiture|Moteur", meta = (ClampMin = "1000.0"))
	float MaxEngineRPM = 7200.0f;

	/** Régime de ralenti en RPM. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Voiture|Moteur", meta = (ClampMin = "500.0"))
	float IdleRPM = 850.0f;

	// ------------------------------------------------------------- Boîte
	/** true = boîte manuelle (le joueur monte/descend les rapports) ; false = automatique. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Voiture|Boîte")
	bool bManualGearbox = true;

	/** Nombre de rapports avant (hors marche arrière et point mort). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Voiture|Boîte", meta = (ClampMin = "2", ClampMax = "8"))
	int32 ForwardGearCount = 6;

	// ---------------------------------------------------------------- ABS
	/** Active le freinage anti-blocage. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Voiture|Freins")
	bool bABS = true;

	/** Rayon de roue (m) utilisé pour convertir la vitesse angulaire en vitesse linéaire. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Voiture|Freins", meta = (ClampMin = "0.1"))
	float WheelRadiusMeters = 0.34f;

	/** Vitesse véhicule (km/h) au-delà de laquelle l'ABS considère qu'une roue bloquée est un verrouillage. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Voiture|Freins")
	float ABSMinSpeedKMH = 12.0f;

	/** Fréquence de pulsation ABS (Hz), typiquement 8-15 Hz sur véhicule réel. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Voiture|Freins", meta = (ClampMin = "4.0", ClampMax = "20.0"))
	float ABSPulseFrequency = 12.0f;

	// --------------------------------------------------------- Télémétrie
	/** Vitesse en km/h (lissée légèrement pour l'affichage). */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	float GetSpeedKMH() const;

	/** Régime moteur courant en RPM. */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	float GetEngineRPM() const;

	/** Régime moteur normalisé [0,1] entre ralenti et rupteur (aiguille compte-tours, audio). */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	float GetNormalizedRPM() const;

	/** Rapport engagé : -1 = marche arrière, 0 = point mort, 1..N = rapports avant. */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	int32 GetCurrentGear() const;

	/** true si le véhicule roule en marche arrière. */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	bool IsInReverse() const;

	/** Glisse longitudinale moyenne des roues motrices [0,1] : pilote le crissement des pneus. */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	float GetAverageWheelSlip() const { return AverageWheelSlip; }

	/** true tant que l'ABS module le freinage (voyant tableau de bord). */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	bool IsABSActive() const { return bABSActive; }

	/** Commande d'accélérateur brute du joueur [0,1]. */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	float GetThrottleInput() const { return ThrottleInput; }

	/** Commande de frein brute du joueur [0,1] (avant modulation ABS). */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	float GetBrakeInput() const { return BrakeInput; }

	/** Commande de frein à main du joueur [0,1]. */
	UFUNCTION(BlueprintPure, Category = "Voiture|Télémétrie")
	float GetHandbrake() const { return HandbrakeInput; }

	// ------------------------------------------------------------ Entrées
	/** Applique l'accélérateur [0,1]. */
	UFUNCTION(BlueprintCallable, Category = "Voiture|Entrées")
	void ApplyThrottleInput(float Value);

	/** Applique le frein [0,1]. */
	UFUNCTION(BlueprintCallable, Category = "Voiture|Entrées")
	void ApplyBrakeInput(float Value);

	/** Applique le braquage [-1,1] (négatif = gauche). */
	UFUNCTION(BlueprintCallable, Category = "Voiture|Entrées")
	void ApplySteeringInput(float Value);

	/** Applique le frein à main [0,1]. */
	UFUNCTION(BlueprintCallable, Category = "Voiture|Entrées")
	void ApplyHandbrakeInput(float Value);

	/** Monte un rapport (boîte manuelle). */
	UFUNCTION(BlueprintCallable, Category = "Voiture|Entrées")
	void ShiftUp();

	/** Descend un rapport (boîte manuelle). */
	UFUNCTION(BlueprintCallable, Category = "Voiture|Entrées")
	void ShiftDown();

	/** Enfonce la marche arrière (boîte manuelle, depuis le point mort ou le 1er). */
	UFUNCTION(BlueprintCallable, Category = "Voiture|Entrées")
	void EngageReverse();

	/** Bascule boîte manuelle / automatique en cours de jeu. */
	UFUNCTION(BlueprintCallable, Category = "Voiture|Entrées")
	void ToggleGearboxMode();

	/** Evenement diffusé à chaque changement de rapport (mains, audio, caméra). */
	DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnGearChanged, int32, NewGear, int32, OldGear);
	UPROPERTY(BlueprintAssignable, Category = "Voiture|Évènements")
	FOnGearChanged OnGearChanged;

	/** Evenement diffusé quand l'ABS entre/sort en action. */
	DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnABSStateChanged, bool, bActive);
	UPROPERTY(BlueprintAssignable, Category = "Voiture|Évènements")
	FOnABSStateChanged OnABSStateChanged;

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

protected:
	virtual void BeginPlay() override;

	/** Recopie la courbe de couple et le régime max dans le moteur physique Chaos. */
	void PushEngineSetupToChaos();

private:
	/** Modulation ABS : retourne le facteur de freinage autorisé [0,1]. */
	float ComputeABSBrakeFactor(float DeltaTime);

	/** Met à jour la glisse moyenne des roues depuis les états Chaos. */
	void UpdateWheelSlip();

	/** Applique un rapport avec garde-fous et notifie les abonnés. */
	void SetGear(int32 NewGear);

	float ThrottleInput = 0.0f;
	float BrakeInput = 0.0f;
	float SteeringInput = 0.0f;
	float HandbrakeInput = 0.0f;

	float SmoothedSpeedKMH = 0.0f;
	float AverageWheelSlip = 0.0f;
	float ABSPulsePhase = 0.0f;
	float ABSFactor = 1.0f;
	bool bABSActive = false;
};
