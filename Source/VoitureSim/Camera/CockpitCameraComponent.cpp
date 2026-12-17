// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "CockpitCameraComponent.h"
#include "GameFramework/Pawn.h"
#include "VoitureSim/Vehicle/VoitureVehicleMovementComponent.h"
#include "VoitureSim/Vehicle/VoitureSurfaceDetectionComponent.h"

UCockpitCameraComponent::UCockpitCameraComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PostPhysics; // la tête suit la physique du châssis
	bUsePawnControlRotation = false;
	ProjectionMode = ECameraProjectionMode::Perspective;
	FieldOfView = 75.0f; // ~ FOV naturel en position assise ; l'ouverture dynamique reste subtile
	NearClipPlane = 1.0f; // évite le clipping sur le volant proche
}

void UCockpitCameraComponent::BeginPlay()
{
	Super::BeginPlay();

	AActor* Owner = GetOwner();
	if (!Movement)
	{
		Movement = Owner ? Owner->FindComponentByClass<UVoitureVehicleMovementComponent>() : nullptr;
	}
	if (!Surfaces && Owner)
	{
		Surfaces = Owner->FindComponentByClass<UVoitureSurfaceDetectionComponent>();
	}
	if (Movement)
	{
		// Le sursaut de tête est déclenché par le changement de rapport du véhicule.
		Movement->OnGearChanged.AddDynamic(this, &UCockpitCameraComponent::OnGearChangedInternal);
	}

	if (APawn* Pawn = Cast<APawn>(Owner))
	{
		LastVelocity = Pawn->GetVelocity();
	}
}

void UCockpitCameraComponent::NotifyGearShift(int32 Direction)
{
	GearJerkDirection = static_cast<float>(FMath::Sign(Direction));
	GearJerkTimer = GearJerkDecaySeconds;
}

// Relais pour la liaison délégué dynamique (le lambda n'est pas autorisé sur DYNAMIC delegate).
void UCockpitCameraComponent::OnGearChangedInternal(int32 /*NewGear*/, int32 /*OldGear*/)
{
	NotifyGearShift(1);
}

void UCockpitCameraComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	APawn* Pawn = Cast<APawn>(GetOwner());
	if (!Pawn || !Movement || DeltaTime <= 0.0f)
	{
		return;
	}

	// -------------------------------------------------- 1) Forces G locales
	// Accélération du véhicule en espace local : X = avant/arrière, Y = latéral.
	const FVector Velocity = Pawn->GetVelocity();
	const FVector WorldAccel = (Velocity - LastVelocity) / DeltaTime;
	LastVelocity = Velocity;

	const FTransform VehicleT = Pawn->GetActorTransform();
	const FVector LocalAccel = VehicleT.InverseTransformVectorNoScale(WorldAccel) / 980.0f; // cm/s² → G

	// Cibles : la tête "traîne" à l'opposé de l'accélération.
	const float GPitch = FMath::Clamp(LocalAccel.X / FMath::Max(MaxGForce, 0.1f), -1.0f, 1.0f);
	const float GRoll  = FMath::Clamp(LocalAccel.Y / FMath::Max(MaxGForce, 0.1f), -1.0f, 1.0f);

	const float TargetPitchDeg = -GPitch * MaxPitchDeg;   // freinage : tête plonge vers l'avant
	const float TargetRollDeg  = -GRoll * MaxRollDeg;     // virage : tête s'incline vers l'extérieur
	const float TargetLateral  = -GRoll * MaxLateralOffset;

	// ------------------------------------------- 2) Ressort tête amorti (cou)
	// Ressort sur chaque axe indépendamment (offsets en cm, rotations en deg).
	float VelY = HeadOffsetVelocity.Y, VelZ = HeadOffsetVelocity.Z;
	HeadOffset.Y = SpringToward(HeadOffset.Y, HeadOffsetVelocity.Y, TargetLateral, DeltaTime, VelY);
	HeadOffset.Z = SpringToward(HeadOffset.Z, HeadOffsetVelocity.Z, 0.0f, DeltaTime, VelZ);
	HeadOffsetVelocity.Y = VelY;
	HeadOffsetVelocity.Z = VelZ;

	float VelPX = HeadRotationVelocity.X, VelPY = HeadRotationVelocity.Y, VelPZ = HeadRotationVelocity.Z;
	HeadRotation.Pitch = SpringToward(HeadRotation.Pitch, HeadRotationVelocity.X, TargetPitchDeg, DeltaTime, VelPX);
	HeadRotation.Roll  = SpringToward(HeadRotation.Roll,  HeadRotationVelocity.Y, TargetRollDeg,  DeltaTime, VelPY);
	HeadRotation.Yaw   = SpringToward(HeadRotation.Yaw,   HeadRotationVelocity.Z, 0.0f,           DeltaTime, VelPZ);
	HeadRotationVelocity = FVector(VelPX, VelPY, VelPZ);

	// -------------------------------------------------- 3) Micro-vibrations
	// Bruit de Perlin dé-phasé par axe ; amplitude = régime moteur + revêtement.
	NoisePhase += DeltaTime;
	float Amplitude = BaseVibrationDeg;
	if (Surfaces)
	{
		const FVoitureSurfaceProfile& Profile = Surfaces->GetDominantProfile();
		Amplitude *= FMath::Lerp(1.0f, 1.0f + Profile.ChassisVibrationIntensity * 4.0f, FMath::Min(SmoothSpeed(), 1.0f));
	}
	if (Movement)
	{
		// Le moteur fait vibrer la carrosserie même à l'arrêt (ralenti) : plancher + régime.
		Amplitude *= FMath::Lerp(0.35f, 1.0f, Movement->GetNormalizedRPM());
	}
	const float NoiseX = FMath::PerlinNoise2D(FVector2D(NoisePhase * VibrationNoiseScale, 0.0f));
	const float NoiseY = FMath::PerlinNoise2D(FVector2D(0.0f, NoisePhase * VibrationNoiseScale));
	const float NoiseZ = FMath::PerlinNoise2D(FVector2D(NoisePhase * VibrationNoiseScale, NoisePhase * VibrationNoiseScale));

	// ------------------------------------------------- 4) Sursaut de rapport
	float JerkPitch = 0.0f;
	if (GearJerkTimer > 0.0f)
	{
		GearJerkTimer -= DeltaTime;
		const float Alpha = FMath::Clamp(GearJerkTimer / FMath::Max(GearJerkDecaySeconds, 0.001f), 0.0f, 1.0f);
		JerkPitch = GearJerkDirection * GearShiftJerkDeg * FMath::Sin(Alpha * PI);
	}

	// ------------------------------------------------------ 5) FOV dynamique
	const float SpeedKMH = Movement ? Movement->GetSpeedKMH() : 0.0f;
	const float SpeedAlpha = FMath::Clamp(SpeedKMH / FMath::Max(SpeedFOVKMH, 1.0f), 0.0f, 1.0f);
	const float TargetFOV = 75.0f + MaxFOVIncrease * SpeedAlpha;

	// --------------------------------------------------------- 6) Application
	SetFieldOfView(FMath::FInterpTo(FieldOfView, TargetFOV, DeltaTime, 3.0f));

	const FRotator FinalRotation = HeadRotation + FRotator(
		NoiseX * Amplitude + JerkPitch,
		NoiseY * Amplitude * 0.5f,
		NoiseZ * Amplitude * 0.35f);

	// La caméra reste assise sur le socket des yeux ; la tête ne fait que bouger autour.
	SetRelativeLocation(FVector(0.0f, HeadOffset.Y, HeadOffset.Z));
	SetRelativeRotation(FinalRotation);
}

float UCockpitCameraComponent::SpringToward(float Current, float /*CurrentVelocity*/, float Target, float DeltaTime, float& OutVelocity) const
{
	// Ressort masse-ressort-amortisseur : accélération = k*(cible - position) - c*vitesse.
	const float Omega = 2.0f * PI * FMath::Max(NeckStiffnessHz, 0.1f);
	const float Stiffness = Omega * Omega;
	const float Damping = 2.0f * NeckDamping * Omega;

	OutVelocity += (Stiffness * (Target - Current) - Damping * OutVelocity) * DeltaTime;
	return Current + OutVelocity * DeltaTime;
}

float UCockpitCameraComponent::SmoothSpeed() const
{
	// La vibration liée à la vitesse est déjà contenue dans le profil de surface ;
	// ce facteur module simplement la montée en régime de roulis avec la vélocité.
	return Movement ? Movement->GetSpeedKMH() / 120.0f : 0.0f;
}
