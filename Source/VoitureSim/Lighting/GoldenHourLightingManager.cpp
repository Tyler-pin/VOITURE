// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "GoldenHourLightingManager.h"
#include "Engine/DirectionalLight.h"
#include "Engine/SkyLight.h"
#include "Engine/ExponentialHeightFog.h"
#include "Engine/VolumetricCloud.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/VolumetricCloudComponent.h"

AGoldenHourLightingManager::AGoldenHourLightingManager()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.bStartWithTickEnabled = false; // tick activé seulement si une dérive est demandée
}

void AGoldenHourLightingManager::BeginPlay()
{
	Super::BeginPlay();

	ApplyGoldenHour(0.0f);
	PrimaryActorTick.SetTickFunctionEnable(DriftDurationSeconds > 0.0f);
}

void AGoldenHourLightingManager::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	ElapsedDrift += DeltaSeconds;
	const float Alpha = FMath::Clamp(ElapsedDrift / FMath::Max(DriftDurationSeconds, 0.01f), 0.0f, 1.0f);
	ApplyGoldenHour(Alpha);

	if (Alpha >= 1.0f)
	{
		// Dérive terminée : le soleil reste bas, plus besoin de ticker.
		PrimaryActorTick.SetTickFunctionEnable(false);
	}
}

void AGoldenHourLightingManager::ApplyGoldenHour(float Alpha01)
{
	// ------------------------------------------------------------- Soleil
	if (Sun)
	{
		if (UDirectionalLightComponent* Light = Cast<UDirectionalLightComponent>(Sun->GetLightComponent()))
		{
			// Direction : élévation basse + azimut ouest (l'or "rentre" par les fenêtres latérales).
			const float ElevationRad = FMath::DegreesToRadians(
				FMath::Lerp(StartSunElevationDeg, EndSunElevationDeg, Alpha01));
			const float AzimuthRad = FMath::DegreesToRadians(SunAzimuthDeg);
			const FVector Direction(
				FMath::Cos(ElevationRad) * FMath::Cos(AzimuthRad),
				FMath::Cos(ElevationRad) * FMath::Sin(AzimuthRad),
				FMath::Sin(ElevationRad));

			Light->SetWorldRotation(FRotationMatrix::MakeFromX(-Direction).Rotator());
			Light->SetIntensity(SunIntensityLux); // unité physique : lux
			Light->SetLightColor(InterpSunColor(Alpha01));
			Light->SetUseTemperature(false); // la couleur artistique prime sur la température
			Light->SetCastShadows(true);
			Light->SetDynamicShadowDistanceMovableLight(15000.0f); // ombres nettes proches, fondu au loin
			Light->bUsedWithVirtualShadowMaps = true;
		}
	}

	// ---------------------------------------------------------- Sky light
	if (Sky)
	{
		if (USkyLightComponent* SkyLight = Cast<USkyLightComponent>(Sky->GetLightComponent()))
		{
			// Ambiance chaude : le ciel rebondit une lumière orangée douce sur les faces à l'ombre.
			SkyLight->SetIntensity(1.6f);
			SkyLight->bRealTimeCapture = true; // recapture avec le ciel HDRI + nuages
			SkyLight->SetCubemapIntensity(1.0f);
			SkyLight->bLowerHemisphereIsBlack = false; // rebond du sol (asphalte chaud) dans les ombres
			SkyLight->RecaptureSky();
		}
	}

	// ----------------------------------------------------------- Brouillard
	if (Fog)
	{
		if (UExponentialHeightFogComponent* FogComponent = Fog->GetComponent())
		{
			FogComponent->SetFogDensity(FogDensity);
			// Teinte fumée chaude : le lointain vire doucement à l'orangé, jamais gris-plomb.
			FogComponent->SetFogInscatteringLuminance(FLinearColor(0.42f, 0.34f, 0.27f) * 6.0f);
			FogComponent->SetStartDistance(3000.0f); // l'habitacle et la route proche restent limpides
			FogComponent->SetFogHeightFalloff(0.35f);
			FogComponent->bEnableVolumetricFog = true;
			FogComponent->SetVolumetricFogExtinctionScale(0.6f); // diffusion douce des faisceaux rasants
			FogComponent->SetVolumetricFogScatteringDistribution(0.85f);
		}
	}

	// ------------------------------------------------------------- Nuages
	if (Clouds)
	{
		if (UVolumetricCloudComponent* CloudComponent = Clouds->GetCloudComponent())
		{
			CloudComponent->LayerBottomAltitude = 2500.0f;
			CloudComponent->LayerHeight = 2000.0f;
			CloudComponent->bEnableSkyLighting = true; // les nuages reçoivent le soleil rasant
			CloudComponent->bHighResolutionAlbedo = true;
		}
	}
}

FLinearColor AGoldenHourLightingManager::InterpSunColor(float Alpha01) const
{
	return FLinearColor::LerpUsingHSV(StartSunColor, EndSunColor, Alpha01);
}
