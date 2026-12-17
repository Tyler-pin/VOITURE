// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "DriverHandsComponent.generated.h"

class UVoitureVehicleMovementComponent;
class USceneComponent;
class UMeshComponent;

/**
 * Mains du conducteur animées sur le volant.
 *
 * Principe : deux cibles IK (scene components) sont déplacées chaque frame le long du
 * volant (position "9h15") et tournent avec l'angle de braquage ; lors d'un passage de
 * vitesse, la main droite glisse vers le levier puis revient. L'AnimBP du conducteur
 * (IK deux-bones vers ces cibles) ne fait que suivre — voir Docs/01_SETUP_SCENE.md §5.
 *
 * Si un socket "SteeringWheelPivot" existe sur l'habitacle, les cibles tournent autour
 * de son axe X local ; sinon les cibles suivent directement l'angle de braquage.
 */
UCLASS(ClassGroup = (VoitureSim), meta = (BlueprintSpawnableComponent))
class VOITURESIM_API UDriverHandsComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UDriverHandsComponent();

	/** Composant de mouvement observé (auto-résolu si null). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Mains|Sources")
	TObjectPtr<UVoitureVehicleMovementComponent> Movement;

	/** Nom du socket pivot du volant sur le maillage habitacle. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Mains|Rendu")
	FName SteeringWheelSocketName = TEXT("SteeringWheelPivot");

	/** Nom du socket du levier de vitesses. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Mains|Rendu")
	FName GearLeverSocketName = TEXT("GearLever");

	/** Maillage habitacle portant les sockets (vide = premier SkeletalMeshComponent du propriétaire). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Mains|Rendu")
	TObjectPtr<UMeshComponent> CockpitMesh;

	/** Angle des mains au repos sur le jante (deg, autour de l'axe du volant ; 0 = sommet). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Mains|Rendu")
	float LeftHandRestAngle = 40.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Mains|Rendu")
	float RightHandRestAngle = -40.0f;

	/** Rayon de la jante (cm) où sont posées les mains. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Mains|Rendu")
	float RimRadius = 18.0f;

	/** Multiplicateur d'angle du volant affiché (le braquage jeu [-1,1] → deg). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Mains|Rendu")
	float MaxWheelRotationDeg = 540.0f;

	/** Durée du geste de passage de vitesse (s). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Mains|Rendu")
	float GearShiftDuration = 0.45f;

	/** Cibles IK publiques pour l'AnimBP (mises à jour chaque frame). */
	UPROPERTY(BlueprintReadOnly, Category = "Mains|IK")
	TObjectPtr<USceneComponent> LeftHandTarget;

	UPROPERTY(BlueprintReadOnly, Category = "Mains|IK")
	TObjectPtr<USceneComponent> RightHandTarget;

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

protected:
	virtual void BeginPlay() override;

private:
	/** Positionne une cible sur la jante, à l'angle donné autour du pivot. */
	void PlaceHandOnRim(USceneComponent* Target, float WheelAngleDeg, float HandAngleDeg) const;

	/** Calcul du braquage courant normalisé [-1,1]. */
	float GetSteerNormalized() const;

	/** Relais pour la liaison du délégué OnGearChanged du composant de mouvement. */
	UFUNCTION()
	void OnGearChangedInternal(int32 NewGear, int32 OldGear);

	/** Gestion du geste de passage de vitesse. */
	void UpdateGearShift(float DeltaTime);

	UPROPERTY()
	TWeakObjectPtr<UMeshComponent> ResolvedCockpitMesh;

	/** 0 = main droite au volant ; 1 = main droite au levier ; interpole entre les deux. */
	float GearShiftAlpha = 0.0f;
	float GearShiftTimer = -1.0f;
	FVector RightHandRimLocation = FVector::ZeroVector;
	FVector GearLeverLocation = FVector::ZeroVector;
	bool bGearLeverValid = false;
};
