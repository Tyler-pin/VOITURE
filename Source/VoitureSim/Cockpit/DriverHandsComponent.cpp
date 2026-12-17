// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "DriverHandsComponent.h"
#include "Components/SceneComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "VoitureSim/Vehicle/VoitureVehicleMovementComponent.h"

UDriverHandsComponent::UDriverHandsComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PostPhysics;
}

void UDriverHandsComponent::BeginPlay()
{
	Super::BeginPlay();

	AActor* Owner = GetOwner();
	if (!Movement && Owner)
	{
		Movement = Owner->FindComponentByClass<UVoitureVehicleMovementComponent>();
	}
	if (!CockpitMesh && Owner)
	{
		CockpitMesh = Owner->FindComponentByClass<USkeletalMeshComponent>();
	}

	if (Owner)
	{
		// Cibles IK créées ici et exposées à l'AnimBP : elles vivent sous le maillage
		// habitacle afin d'hériter des vibrations du châssis.
		LeftHandTarget = NewObject<USceneComponent>(Owner, TEXT("LeftHandIKTarget"));
		RightHandTarget = NewObject<USceneComponent>(Owner, TEXT("RightHandIKTarget"));
		if (CockpitMesh)
		{
			LeftHandTarget->SetupAttachment(CockpitMesh);
			RightHandTarget->SetupAttachment(CockpitMesh);
			ResolvedCockpitMesh = CockpitMesh;
		}
		else
		{
			LeftHandTarget->SetupAttachment(Owner->GetRootComponent());
			RightHandTarget->SetupAttachment(Owner->GetRootComponent());
		}
		LeftHandTarget->RegisterComponent();
		RightHandTarget->RegisterComponent();

		if (CockpitMesh)
		{
			bGearLeverValid = CockpitMesh->DoesSocketExist(GearLeverSocketName);
			if (bGearLeverValid)
			{
				GearLeverLocation = CockpitMesh->GetSocketTransform(GearLeverSocketName).GetLocation();
			}
		}
	}

	if (Movement)
	{
		Movement->OnGearChanged.AddDynamic(this, &UDriverHandsComponent::OnGearChangedInternal);
	}
}

void UDriverHandsComponent::OnGearChangedInternal(int32 /*NewGear*/, int32 /*OldGear*/)
{
	GearShiftTimer = GearShiftDuration;
}

void UDriverHandsComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	if (!LeftHandTarget || !RightHandTarget || !ResolvedCockpitMesh.IsValid())
	{
		return;
	}

	UpdateGearShift(DeltaTime);

	const float SteerNorm = GetSteerNormalized();
	const float WheelAngleDeg = SteerNorm * MaxWheelRotationDeg;

	// Les deux mains tournent avec le volant ; la droite quitte la jante pendant un passage.
	PlaceHandOnRim(LeftHandTarget, WheelAngleDeg, LeftHandRestAngle);
	PlaceHandOnRim(RightHandTarget, WheelAngleDeg, RightHandRestAngle);

	if (GearShiftAlpha > KINDA_SMALL_NUMBER && bGearLeverValid)
	{
		const FVector Blended = FMath::Lerp(
			RightHandTarget->GetComponentLocation(),
			GearLeverLocation,
			FMath::SmoothStep(0.0f, 1.0f, GearShiftAlpha));
		RightHandTarget->SetWorldLocation(Blended);
	}
}

void UDriverHandsComponent::UpdateGearShift(float DeltaTime)
{
	if (GearShiftTimer >= 0.0f)
	{
		// Aller-retour : montée 0 → 1 (vers le levier) sur la première moitié,
		// redescende 1 → 0 (retour au volant) sur la seconde.
		const float Half = FMath::Max(GearShiftDuration * 0.5f, 0.01f);
		const float Elapsed = GearShiftDuration - GearShiftTimer;
		GearShiftAlpha = (Elapsed < Half)
			? FMath::Clamp(Elapsed / Half, 0.0f, 1.0f)
			: FMath::Clamp(2.0f - Elapsed / Half, 0.0f, 1.0f);
		GearShiftTimer -= DeltaTime;
	}
	else
	{
		GearShiftAlpha = 0.0f;
	}
}

void UDriverHandsComponent::PlaceHandOnRim(USceneComponent* Target, float WheelAngleDeg, float HandAngleDeg) const
{
	const UMeshComponent* Mesh = ResolvedCockpitMesh.Get();
	if (!Mesh || !Mesh->DoesSocketExist(SteeringWheelSocketName))
	{
		return;
	}

	const FTransform Pivot = Mesh->GetSocketTransform(SteeringWheelSocketName);

	// Position sur la jante : cercle de rayon RimRadius dans le plan du volant (axe X local).
	const float TotalAngleDeg = HandAngleDeg + WheelAngleDeg;
	const float Radians = FMath::DegreesToRadians(TotalAngleDeg);
	const FVector RimOffset(
		0.0f,
		FMath::Cos(Radians) * RimRadius,
		FMath::Sin(Radians) * RimRadius);

	// Rotation de la main : alignée sur la jante, paume vers le centre.
	const FRotator HandRotation(0.0f, TotalAngleDeg + 90.0f, 0.0f);

	Target->SetWorldLocationAndRotation(Pivot.TransformPositionNoScale(RimOffset), Pivot.TransformRotation(FQuat(HandRotation)));
}

float UDriverHandsComponent::GetSteerNormalized() const
{
	return Movement ? FMath::Clamp(Movement->GetSteeringInput(), -1.0f, 1.0f) : 0.0f;
}
