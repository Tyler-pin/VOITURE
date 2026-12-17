// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "WheeledVehiclePawn.h"
#include "VoitureVehiclePawn.generated.h"

class UCockpitCameraComponent;
class UDashboardComponent;
class UDriverHandsComponent;
class UMirrorComponent;
class UEngineAudioComponent;
class UVoitureSurfaceDetectionComponent;
class USkeletalMeshComponent;
class UInputAction;
class UInputMappingContext;
struct FInputActionValue;

/**
 * Pawn véhicule du simulateur : cabine photoréaliste première personne.
 *
 * Assemble :
 *  - le châssis Chaos (WheeledVehiclePawn) et son composant de mouvement réaliste ;
 *  - l'habitacle (skeletal mesh cockpit) avec caméra yeux, tableau de bord animé,
 *    mains IK, rétroviseurs planaires et audio dynamique ;
 *  - les entrées Enhanced Input créées en code (aucun asset requis pour ce prototype :
 *    W/A/S/D + flèches, Espace frein à main, A/E rapports, R marche arrière, G boîte).
 */
UCLASS(Abstract)
class VOITURESIM_API AVoitureVehiclePawn : public AWheeledVehiclePawn
{
	GENERATED_BODY()

public:
	AVoitureVehiclePawn();

	// ------------------------------------------------------------ Habitacle
	/** Maillage habitacle (planches de bord, sièges, volant, levier) avec sockets :
	 *  "EyeSocket", "SteeringWheelPivot", "GearLever", "MirrorInner", "MirrorLeft", "MirrorRight". */
	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "Habitacle")
	TObjectPtr<USkeletalMeshComponent> CockpitMesh;

	/** Caméra yeux du conducteur (inertie, forces G, vibrations). */
	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "Habitacle")
	TObjectPtr<UCockpitCameraComponent> CockpitCamera;

	/** Tableau de bord animé (MID de jauges). */
	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "Habitacle")
	TObjectPtr<UDashboardComponent> Dashboard;

	/** Mains du conducteur sur le volant. */
	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "Habitacle")
	TObjectPtr<UDriverHandsComponent> Hands;

	/** Rétroviseurs temps réel. */
	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "Habitacle")
	TObjectPtr<UMirrorComponent> Mirrors;

	/** Audio dynamique moteur/pneus/vent. */
	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "Habitacle")
	TObjectPtr<UEngineAudioComponent> EngineAudio;

	/** Détection du revêtement sous les roues. */
	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly, Category = "Physique")
	TObjectPtr<UVoitureSurfaceDetectionComponent> Surfaces;

	// -------------------------------------------------------------- Accès
	/** Composant de mouvement typé du projet (cast du composant Chaos de base). */
	UFUNCTION(BlueprintPure, Category = "Voiture")
	UVoitureVehicleMovementComponent* GetVoitureMovement() const { return VoitureMovement; }

	virtual void Tick(float DeltaSeconds) override;
	virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;
	virtual void PossessedBy(AController* NewController) override;

protected:
	virtual void BeginPlay() override;

	// ------------------------------------------------------ Entrées (IA en code)
	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputMappingContext> DefaultMappingContext;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_Throttle;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_Brake;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_Steer;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_Handbrake;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_ShiftUp;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_ShiftDown;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_Reverse;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_ToggleGearbox;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_LeftTurnSignal;

	UPROPERTY(VisibleAnywhere, Category = "Voiture|Entrées")
	TObjectPtr<UInputAction> IA_RightTurnSignal;

	void OnThrottle(const FInputActionValue& Value);
	void OnBrake(const FInputActionValue& Value);
	void OnSteer(const FInputActionValue& Value);
	void OnHandbrake(const FInputActionValue& Value);
	void OnShiftUp(const FInputActionValue& Value);
	void OnShiftDown(const FInputActionValue& Value);
	void OnReverse(const FInputActionValue& Value);
	void OnToggleGearbox(const FInputActionValue& Value);
	void OnLeftTurnSignal(const FInputActionValue& Value);
	void OnRightTurnSignal(const FInputActionValue& Value);

private:
	/** Crée les UInputAction et l'InputMappingContext en code (prototype sans assets d'input). */
	void BuildInputAssets();

	/** Ajoute l'IMC au sous-système Enhanced Input du joueur local. */
	void PushMappingContext();

	UPROPERTY()
	TObjectPtr<UVoitureVehicleMovementComponent> VoitureMovement;
};
