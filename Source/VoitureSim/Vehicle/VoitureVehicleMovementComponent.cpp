// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "VoitureVehicleMovementComponent.h"
#include "Engine/World.h"

UVoitureVehicleMovementComponent::UVoitureVehicleMovementComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PrePhysics;

	// Courbe de couple par défaut d'un 4 cylindres atmosphérique de ~180 ch :
	// montée progressive, plateau vers 4500-5000 RPM, chute avant le rupteur.
	EngineTorqueCurve.GetRichCurve()->AddKey(1000.0f, 180.0f);
	EngineTorqueCurve.GetRichCurve()->AddKey(2500.0f, 280.0f);
	EngineTorqueCurve.GetRichCurve()->AddKey(3500.0f, 320.0f);
	EngineTorqueCurve.GetRichCurve()->AddKey(4700.0f, 350.0f);
	EngineTorqueCurve.GetRichCurve()->AddKey(5800.0f, 320.0f);
	EngineTorqueCurve.GetRichCurve()->AddKey(6800.0f, 260.0f);
	EngineTorqueCurve.GetRichCurve()->AddKey(7200.0f, 200.0f);
}

void UVoitureVehicleMovementComponent::BeginPlay()
{
	Super::BeginPlay();

	PushEngineSetupToChaos();

	// Mode de boîte initial : le composant Chaos gère l'auto-shift natif.
	SetUseAutomaticGearBox(!bManualGearbox);
}

void UVoitureVehicleMovementComponent::PushEngineSetupToChaos()
{
	// Copie du setup moteur Chaos, injection de notre courbe et de nos régimes.
	FVehicleEngineConfig NewEngineConfig = EngineSetup;
	NewEngineConfig.TorqueCurve = EngineTorqueCurve;
	NewEngineConfig.MaxRPM = MaxEngineRPM;
	NewEngineConfig.IdleRPM = IdleRPM;
	UpdateEngineSetup(NewEngineConfig);
}

void UVoitureVehicleMovementComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	// 1) Transmission des commandes joueur au simulateur Chaos,
	//    le frein est déjà pondéré par le facteur ABS calculé au tick précédent.
	SetThrottleInput(ThrottleInput);
	SetBrakeInput(BrakeInput * ABSFactor);
	SetSteeringInput(SteeringInput);
	SetHandbrakeInput(HandbrakeInput);

	// 2) Simulation physique Chaos (transfert de masse, suspensions, pneus).
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	// 3) Télémétrie lissée pour le reste du jeu.
	const float SpeedKMH = FMath::Abs(GetForwardSpeed()) * 0.036f; // cm/s → km/h
	SmoothedSpeedKMH = FMath::FInterpTo(SmoothedSpeedKMH, SpeedKMH, DeltaTime, 10.0f);

	UpdateWheelSlip();

	// 4) ABS : calcule le facteur de freinage du prochain tick et notifie les changements d'état.
	const float NewABSFactor = (bABS && BrakeInput > KINDA_SMALL_NUMBER)
		? ComputeABSBrakeFactor(DeltaTime)
		: 1.0f;

	const bool bWasABSActive = bABSActive;
	bABSActive = NewABSFactor < 0.99f;
	ABSFactor = NewABSFactor;

	if (bABSActive != bWasABSActive)
	{
		OnABSStateChanged.Broadcast(bABSActive);
	}
}

float UVoitureVehicleMovementComponent::ComputeABSBrakeFactor(float DeltaTime)
{
	const TArray<Chaos::FWheelStatus>& Wheels = GetWheelsStates();
	if (Wheels.Num() == 0)
	{
		return 1.0f;
	}

	const float VehicleSpeedMS = FMath::Abs(GetForwardSpeed()) * 0.01f;
	if (VehicleSpeedMS * 3.6f < ABSMinSpeedKMH)
	{
		return 1.0f; // trop lent : l'ABS laisse la roue s'immobiliser normalement
	}

	// Une roue est "verrouillée" si elle ne tourne quasiment plus alors que le véhicule roule.
	int32 LockedWheels = 0;
	int32 ContactWheels = 0;
	for (const Chaos::FWheelStatus& Wheel : Wheels)
	{
		if (!Wheel.bInContact)
		{
			continue;
		}
		++ContactWheels;
		const float WheelLinearSpeedMS = FMath::Abs(Wheel.AngularVelocity) * WheelRadiusMeters;
		if (WheelLinearSpeedMS < VehicleSpeedMS * 0.15f)
		{
			++LockedWheels;
		}
	}

	if (LockedWheels == 0 || ContactWheels == 0)
	{
		return 1.0f; // adhérence pleine
	}

	// Pulsation ABS : relâchement périodique du frein à la fréquence calibrée,
	// l'ampleur dépend de la proportion de roues bloquées.
	ABSPulsePhase += DeltaTime * ABSPulseFrequency * 2.0f * PI;
	const float Pulse = 0.5f - 0.5f * FMath::Cos(ABSPulsePhase);
	const float LockSeverity = static_cast<float>(LockedWheels) / static_cast<float>(ContactWheels);
	return FMath::Lerp(1.0f, FMath::Lerp(1.0f, 0.35f, Pulse), LockSeverity);
}

void UVoitureVehicleMovementComponent::UpdateWheelSlip()
{
	const TArray<Chaos::FWheelStatus>& Wheels = GetWheelsStates();
	const float VehicleSpeedMS = FMath::Abs(GetForwardSpeed()) * 0.01f;

	float SlipSum = 0.0f;
	int32 ContactWheels = 0;
	for (const Chaos::FWheelStatus& Wheel : Wheels)
	{
		if (!Wheel.bInContact)
		{
			continue;
		}
		++ContactWheels;

		// Glisse longitudinale = différence normalisée entre vitesse du véhicule et
		// vitesse linéaire de la roue (couvre aussi bien le blocage que le patinage).
		const float WheelLinearSpeedMS = Wheel.AngularVelocity * WheelRadiusMeters;
		const float Slip = FMath::Abs(VehicleSpeedMS - WheelLinearSpeedMS)
			/ FMath::Max(VehicleSpeedMS, 4.0f);
		SlipSum += FMath::Clamp(Slip, 0.0f, 1.0f);
	}

	AverageWheelSlip = (ContactWheels > 0) ? SlipSum / static_cast<float>(ContactWheels) : 0.0f;
}

// -------------------------------------------------------------- Entrées

void UVoitureVehicleMovementComponent::ApplyThrottleInput(float Value)
{
	ThrottleInput = FMath::Clamp(Value, 0.0f, 1.0f);
	// Frein et accélérateur s'excluent : réaliste et évite le "brake-torque" parasite.
	if (ThrottleInput > KINDA_SMALL_NUMBER)
	{
		BrakeInput = 0.0f;
	}
}

void UVoitureVehicleMovementComponent::ApplyBrakeInput(float Value)
{
	BrakeInput = FMath::Clamp(Value, 0.0f, 1.0f);
	if (BrakeInput > KINDA_SMALL_NUMBER)
	{
		ThrottleInput = 0.0f;
	}
}

void UVoitureVehicleMovementComponent::ApplySteeringInput(float Value)
{
	SteeringInput = FMath::Clamp(Value, -1.0f, 1.0f);
}

void UVoitureVehicleMovementComponent::ApplyHandbrakeInput(float Value)
{
	HandbrakeInput = FMath::Clamp(Value, 0.0f, 1.0f);
}

void UVoitureVehicleMovementComponent::ShiftUp()
{
	if (bManualGearbox)
	{
		SetGear(GetCurrentGear() + 1);
	}
}

void UVoitureVehicleMovementComponent::ShiftDown()
{
	if (bManualGearbox)
	{
		SetGear(GetCurrentGear() - 1);
	}
}

void UVoitureVehicleMovementComponent::EngageReverse()
{
	if (bManualGearbox && GetCurrentGear() <= 1)
	{
		SetGear(-1);
	}
}

void UVoitureVehicleMovementComponent::ToggleGearboxMode()
{
	bManualGearbox = !bManualGearbox;
	SetUseAutomaticGearBox(!bManualGearbox);
}

void UVoitureVehicleMovementComponent::SetGear(int32 NewGear)
{
	const int32 OldGear = GetCurrentGear();

	// Garde-fous : bornes de la boîte, refus d'enficher la marche arrière à pleine vitesse avant.
	NewGear = FMath::Clamp(NewGear, -1, ForwardGearCount);
	if (NewGear == OldGear)
	{
		return;
	}
	if (NewGear <= 0 && OldGear > 0 && FMath::Abs(GetForwardSpeed()) > 100.0f)
	{
		return; // véhicule encore en mouvement avant : passage au point mort seulement
	}

	SetTargetGear(NewGear, /*bImmediate*/ true);
	OnGearChanged.Broadcast(NewGear, OldGear);
}

// ---------------------------------------------------------- Télémétrie

float UVoitureVehicleMovementComponent::GetSpeedKMH() const
{
	return SmoothedSpeedKMH;
}

float UVoitureVehicleMovementComponent::GetEngineRPM() const
{
	return FMath::Max(GetEngineRotationSpeed(), IdleRPM * 0.5f);
}

float UVoitureVehicleMovementComponent::GetNormalizedRPM() const
{
	const float RPM = GetEngineRPM();
	return FMath::Clamp((RPM - IdleRPM) / FMath::Max(MaxEngineRPM - IdleRPM, 1.0f), 0.0f, 1.0f);
}

int32 UVoitureVehicleMovementComponent::GetCurrentGear() const
{
	return Super::GetCurrentGear();
}

bool UVoitureVehicleMovementComponent::IsInReverse() const
{
	return GetCurrentGear() < 0;
}
