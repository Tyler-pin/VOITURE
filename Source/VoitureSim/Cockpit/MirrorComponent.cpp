// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "MirrorComponent.h"
#include "Components/PlanarReflectionComponent.h"
#include "Engine/World.h"

UMirrorComponent::UMirrorComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickInterval = 0.25f; // régulation qualité : 4 mesures/seconde suffisent
}

void UMirrorComponent::BeginPlay()
{
	Super::BeginPlay();
	CollectMirrors();
	ApplyToOwnerMirrors();
	CurrentScreenPercentage = static_cast<float>(ScreenPercentage);
}

void UMirrorComponent::CollectMirrors()
{
	Mirrors.Reset();
	AActor* Owner = GetOwner();
	if (!Owner)
	{
		return;
	}

	// Tous les planar reflections descendants : intérieur, rétroviseurs gauche et droit.
	TArray<UPlanarReflectionComponent*> Found;
	Owner->GetComponents<UPlanarReflectionComponent>(Found);
	Mirrors.Append(Found);
}

void UMirrorComponent::ApplyToOwnerMirrors()
{
	for (UPlanarReflectionComponent* Mirror : Mirrors)
	{
		if (!Mirror)
		{
			continue;
		}

		Mirror->SetScreenPercentage(static_cast<float>(ScreenPercentage));
		Mirror->DesiredResXY = FIntPoint(DesiredResolution, DesiredResolution);
		Mirror->PrefilterRoughness = PrefilterRoughness;
		Mirror->ReflectionDistance = ReflectionDistance;
		Mirror->bCaptureEveryFrame = true;

		// Masque les composants perturbateurs (la caméra vue de l'extérieur, les IK, etc.).
		for (UPrimitiveComponent* Hidden : HiddenFromReflections)
		{
			if (Hidden)
			{
				Mirror->HideComponent(Hidden);
			}
		}
	}
}

void UMirrorComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	const UWorld* World = GetWorld();
	if (World == nullptr || Mirrors.Num() == 0)
	{
		return;
	}

	// Moyenne glissante du FPS (les délais de tick de 0,25 s lissent naturellement).
	const float FPS = 1.0f / FMath::Max(World->GetDeltaSeconds(), 0.001f);
	FPSAverage = FMath::Lerp(FPSAverage, FPS, 0.5f);

	// Régulation : chaque miroir coûte une passe de scène. Sous le seuil, on réduit
	// le screen percentage des 3 miroirs ; au-dessus, on restaure.
	if (!bQualityDropped && FPSAverage < QualityDropFPS)
	{
		bQualityDropped = true;
		CurrentScreenPercentage = FMath::Max(ScreenPercentage - 25.0f, 25.0f);
		for (UPlanarReflectionComponent* Mirror : Mirrors)
		{
			if (Mirror)
			{
				Mirror->SetScreenPercentage(CurrentScreenPercentage);
			}
		}
	}
	else if (bQualityDropped && FPSAverage > QualityRestoreFPS)
	{
		bQualityDropped = false;
		CurrentScreenPercentage = static_cast<float>(ScreenPercentage);
		for (UPlanarReflectionComponent* Mirror : Mirrors)
		{
			if (Mirror)
			{
				Mirror->SetScreenPercentage(CurrentScreenPercentage);
			}
		}
	}
}
