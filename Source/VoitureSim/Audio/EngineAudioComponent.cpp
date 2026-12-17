// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "EngineAudioComponent.h"
#include "Components/AudioComponent.h"
#include "VoitureSim/Vehicle/VoitureVehicleMovementComponent.h"
#include "VoitureSim/Vehicle/VoitureSurfaceDetectionComponent.h"

UEngineAudioComponent::UEngineAudioComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PostPhysics;
}

void UEngineAudioComponent::BeginPlay()
{
	Super::BeginPlay();

	AActor* Owner = GetOwner();
	if (!Movement && Owner)
	{
		Movement = Owner->FindComponentByClass<UVoitureVehicleMovementComponent>();
	}
	if (!Surfaces && Owner)
	{
		Surfaces = Owner->FindComponentByClass<UVoitureSurfaceDetectionComponent>();
	}

	if (Movement)
	{
		// Le crissement se déclenche aussi nettement à l'entrée d'une glisse ABS.
		Movement->OnABSStateChanged.AddDynamic(this, &UEngineAudioComponent::OnABSStateChangedInternal);
	}

	StartEngine();
}

void UEngineAudioComponent::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
	StopEngine();
	Super::EndPlay(EndPlayReason);
}

UAudioComponent* UEngineAudioComponent::SpawnLayer(USoundBase* Sound, FName Name, bool bApplyCabinFilter)
{
	UAudioComponent* Layer = NewObject<UAudioComponent>(GetOwner(), Name);
	if (!Layer || !Sound)
	{
		return nullptr;
	}

	Layer->SetSound(Sound);
	Layer->bAutoActivate = false;
	Layer->bIsUISound = false;
	Layer->SetupAttachment(GetOwner()->GetRootComponent());
	Layer->bAllowSpatialization = false; // mixage global : les couches sont équilibrées à la main
	Layer->RegisterComponent();
	Layer->Play();

	if (bApplyCabinFilter)
	{
		Layer->SetLowPassFilterEnabled(true);
		Layer->SetLowPassFilterFrequency(CabinLowPassClosedHz);
	}

	return Layer;
}

void UEngineAudioComponent::StartEngine()
{
	if (bEngineStarted || !Sounds)
	{
		return;
	}

	// Les couches moteur et roulement sont filtrées par l'habitacle ;
	// le vent et le crissement passent par les vitres (moins filtrés).
	EngineLowLayer = SpawnLayer(Sounds->EngineLowRPM, TEXT("EngineLowAudio"), true);
	EngineHighLayer = SpawnLayer(Sounds->EngineHighRPM, TEXT("EngineHighAudio"), true);
	ExhaustLayer = SpawnLayer(Sounds->Exhaust, TEXT("ExhaustAudio"), true);
	RollingLayer = SpawnLayer(Sounds->TireRolling, TEXT("RollingAudio"), true);
	SquealLayer = SpawnLayer(Sounds->TireSqueal, TEXT("SquealAudio"), false);
	WindLayer = SpawnLayer(Sounds->Wind, TEXT("WindAudio"), false);

	bEngineStarted = true;
}

void UEngineAudioComponent::StopEngine()
{
	UAudioComponent* Layers[] = { EngineLowLayer, EngineHighLayer, ExhaustLayer, RollingLayer, SquealLayer, WindLayer };
	for (UAudioComponent* Layer : Layers)
	{
		if (Layer)
		{
			Layer->Stop();
		}
	}
	bEngineStarted = false;
}

void UEngineAudioComponent::OnABSStateChangedInternal(bool bActive)
{
	if (SquealLayer)
	{
		// Entrée ABS : choc de crissement bref, la couche de glisse prend le relais.
		SquealLayer->SetVolumeMultiplier(bActive ? 0.9f : 0.0f);
	}
}

void UEngineAudioComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	if (!Movement || !bEngineStarted)
	{
		return;
	}

	UpdateEngineLayers(DeltaTime);
	UpdateEnvironmentLayers(DeltaTime);
}

void UEngineAudioComponent::UpdateEngineLayers(float DeltaTime)
{
	const float RPM01 = Movement->GetNormalizedRPM();
	const float Throttle = Movement->GetThrottleInput();
	const float SpeedKMH = Movement->GetSpeedKMH();

	// Crossfade bas/haut : les harmoniques hautes n'existent qu'à partir de ~40 % du régime.
	const float HighAlpha = FMath::SmoothStep(0.0f, 1.0f, (RPM01 - 0.25f) / 0.5f);
	if (EngineLowLayer)
	{
		EngineLowLayer->SetVolumeMultiplier(FMath::Lerp(0.45f, 0.8f, Throttle) * (1.0f - HighAlpha * 0.6f));
		EngineLowLayer->SetPitchMultiplier(FMath::Lerp(0.8f, 1.6f, RPM01));
	}
	if (EngineHighLayer)
	{
		EngineHighLayer->SetVolumeMultiplier(HighAlpha * FMath::Lerp(0.15f, 0.85f, Throttle));
		EngineHighLayer->SetPitchMultiplier(FMath::Lerp(0.9f, 1.7f, RPM01));
	}

	// Échappement : fort à la charge, "pop" de détente au lever de pied à haut régime.
	if (ExhaustLayer)
	{
		const bool bLiftOff = Throttle < 0.05f && RPM01 > 0.6f;
		ExhaustLayer->SetVolumeMultiplier(FMath::Lerp(0.25f, 0.9f, Throttle) + (bLiftOff ? 0.2f : 0.0f));
		ExhaustLayer->SetPitchMultiplier(bLiftOff ? FMath::Lerp(0.85f, 0.7f, RPM01) : FMath::Lerp(0.9f, 1.4f, RPM01));
	}
}

void UEngineAudioComponent::UpdateEnvironmentLayers(float DeltaTime)
{
	const float SpeedKMH = Movement->GetSpeedKMH();
	const float SpeedAlpha = FMath::Clamp(SpeedKMH / 180.0f, 0.0f, 1.0f);

	// Roulement : suit l'intensité du profil de surface, nul à l'arrêt.
	if (RollingLayer)
	{
		float RollIntensity = 0.0f;
		if (Surfaces && SpeedKMH > 1.0f)
		{
			RollIntensity = Surfaces->GetDominantProfile().RollNoiseIntensity
				* FMath::SmoothStep(0.0f, 0.4f, SpeedAlpha);
		}
		RollingLayer->SetVolumeMultiplier(RollIntensity * 0.8f);
		RollingLayer->SetPitchMultiplier(FMath::Lerp(0.9f, 1.5f, SpeedAlpha)); // texture qui monte en cadence
	}

	// Crissement : glisse des roues × intensité de surface (quasi muet sur gravier mouillé).
	if (SquealLayer)
	{
		float SquealIntensity = Movement->GetAverageWheelSlip();
		if (Surfaces)
		{
			SquealIntensity *= Surfaces->GetDominantProfile().TireSquealIntensity;
		}
		// Seuil : un léger patinage reste silencieux, la vraie glisse "chante".
		SquealLayer->SetVolumeMultiplier(FMath::SmoothStep(0.12f, 0.55f, SquealIntensity) * 0.9f);
		SquealLayer->SetPitchMultiplier(FMath::Lerp(1.0f, 1.15f, FMath::Clamp(SquealIntensity, 0.0f, 1.0f)));
	}

	// Vent : croît avec le carré de la vitesse, filtré par l'habitacle.
	if (WindLayer)
	{
		const float WindIntensity = FMath::Pow(SpeedAlpha, 2.0f);
		WindLayer->SetVolumeMultiplier(WindIntensity * 0.7f);
	}

	ApplyCabinFilter(WindLayer, DeltaTime);
	ApplyCabinFilter(SquealLayer, DeltaTime);
}

void UEngineAudioComponent::ApplyCabinFilter(UAudioComponent* Layer, float DeltaTime)
{
	if (!Layer)
	{
		return;
	}

	// Ouverture d'habitacle : fenêtres fermées = étouffé ; vitesse + fenêtres = plus ouvert.
	const float SpeedOpenness = FMath::Clamp(Movement ? Movement->GetSpeedKMH() / FMath::Max(SpeedHalfOpenKMH, 1.0f) : 0.0f, 0.0f, 1.0f);
	const float TargetOpenness = (bWindowsOpen ? 1.0f : 0.0f) * 0.6f + SpeedOpenness * 0.4f;

	// Lissage : évite le pompage perceptible du filtre.
	CurrentCabinOpenness = FMath::FInterpTo(CurrentCabinOpenness, TargetOpenness, DeltaTime, 2.0f);
	const float Frequency = FMath::Lerp(CabinLowPassClosedHz, CabinLowPassOpenHz, CurrentCabinOpenness);
	Layer->SetLowPassFilterFrequency(Frequency);
}
