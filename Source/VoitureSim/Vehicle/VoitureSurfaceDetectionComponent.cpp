// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "VoitureSurfaceDetectionComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "PhysicalMaterials/PhysicalMaterial.h"
#include "Engine/World.h"

UVoitureSurfaceDetectionComponent::UVoitureSurfaceDetectionComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PostPhysics; // sonde après la simulation : positions fiables

	// Profils de surface par défaut calibrés pour un rendu réaliste :
	// l'asphalte sec accroche et "chante" peu, le mouillé réduit le crissement,
	// le gravier vibre fort et roule bruyamment.
	SurfaceProfiles.Add(EVoitureSurfaceType::AsphaltDry, FVoitureSurfaceProfile());
	FVoitureSurfaceProfile Wet;
	Wet.GripMultiplier = 0.72f;
	Wet.RollNoiseIntensity = 0.65f;
	Wet.TireSquealIntensity = 0.25f;
	Wet.ChassisVibrationIntensity = 0.35f;
	Wet.bWet = true;
	SurfaceProfiles.Add(EVoitureSurfaceType::AsphaltWet, Wet);
	FVoitureSurfaceProfile Gravel;
	Gravel.GripMultiplier = 0.55f;
	Gravel.RollNoiseIntensity = 0.9f;
	Gravel.TireSquealIntensity = 0.1f;
	Gravel.ChassisVibrationIntensity = 0.85f;
	SurfaceProfiles.Add(EVoitureSurfaceType::Gravel, Gravel);
	FVoitureSurfaceProfile Dirt;
	Dirt.GripMultiplier = 0.5f;
	Dirt.RollNoiseIntensity = 0.8f;
	Dirt.TireSquealIntensity = 0.1f;
	Dirt.ChassisVibrationIntensity = 0.8f;
	SurfaceProfiles.Add(EVoitureSurfaceType::Dirt, Dirt);
}

void UVoitureSurfaceDetectionComponent::BeginPlay()
{
	Super::BeginPlay();
	WheelSurfaces.Init(EVoitureSurfaceType::Unknown, FMath::Max(1, WheelCount));
}

void UVoitureSurfaceDetectionComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	const UWorld* World = GetWorld();
	if (!World || !GetOwner())
	{
		return;
	}

	// Fréquence de sondage réduite : les profils changent lentement, inutile de tracer 8 roues à 120 Hz.
	static constexpr float ProbeInterval = 0.1f;
	static float TimeSinceProbe = ProbeInterval; // première sonde immédiate
	TimeSinceProbe += DeltaTime;
	if (!bTickEveryFrame && TimeSinceProbe < ProbeInterval)
	{
		return;
	}
	TimeSinceProbe = 0.0f;

	// Sonde chaque roue et agrège les types de surfaces.
	TArray<int32> SurfaceCounts;
	SurfaceCounts.Init(0, static_cast<int32>(EVoitureSurfaceType::Curb) + 1);
	int32 ContactWheels = 0;
	int32 WetWheels = 0;

	FCollisionQueryParams Params(SCENE_QUERY_STAT(VoitureSurfaceProbe), /*bTraceComplex*/ false);
	Params.AddIgnoredActor(GetOwner());

	for (int32 Wheel = 0; Wheel < FMath::Max(1, WheelCount); ++Wheel)
	{
		FVector Start, Down;
		if (!GetWheelProbeStart(Wheel, Start, Down))
		{
			continue;
		}

		FHitResult Hit;
		const bool bHit = World->LineTraceSingleByChannel(Hit, Start, Start + Down * (ProbeHeight + ProbeDepth),
			RoadTraceChannel, Params);

		const EVoitureSurfaceType Type = bHit ? ResolveSurface(Hit) : EVoitureSurfaceType::Unknown;
		WheelSurfaces[Wheel] = Type;

		if (bHit)
		{
			++ContactWheels;
			SurfaceCounts[static_cast<int32>(Type)]++;
			const FVoitureSurfaceProfile* Profile = SurfaceProfiles.Find(Type);
			if (Profile && Profile->bWet)
			{
				++WetWheels;
			}
		}
	}

	// Surface dominante = la plus fréquente parmi les roues en contact.
	int32 BestCount = 0;
	EVoitureSurfaceType Best = EVoitureSurfaceType::AsphaltDry;
	for (int32 Idx = 0; Idx < SurfaceCounts.Num(); ++Idx)
	{
		if (SurfaceCounts[Idx] > BestCount)
		{
			BestCount = SurfaceCounts[Idx];
			Best = static_cast<EVoitureSurfaceType>(Idx);
		}
	}
	DominantSurface = (ContactWheels > 0) ? Best : EVoitureSurfaceType::Unknown;
	WetFraction = (ContactWheels > 0) ? static_cast<float>(WetWheels) / static_cast<float>(ContactWheels) : 0.0f;
}

bool UVoitureSurfaceDetectionComponent::GetWheelProbeStart(int32 WheelIndex, FVector& OutStart, FVector& OutDown) const
{
	const AActor* Owner = GetOwner();
	if (!Owner)
	{
		return false;
	}

	// Priorité aux sockets nommés "Wheel_<Index>" du maillage principal (châssis).
	if (const USkeletalMeshComponent* Body = Owner->FindComponentByClass<USkeletalMeshComponent>())
	{
		const FName SocketName = FName(*FString::Printf(TEXT("Wheel_%d"), WheelIndex));
		if (Body->DoesSocketExist(SocketName))
		{
			OutStart = Body->GetSocketLocation(SocketName);
			OutDown = -Body->GetUpVector();
			return true;
		}
	}

	// Repli : coin avant-gauche, répartition standard 4 roues autour de l'origine du châssis.
	static const FVector Offsets[4] = {
		FVector( 135.0f,  -80.0f, 0.0f),
		FVector( 135.0f,   80.0f, 0.0f),
		FVector(-135.0f,  -80.0f, 0.0f),
		FVector(-135.0f,   80.0f, 0.0f)
	};
	const FVector& Offset = Offsets[WheelIndex % 4];
	OutStart = Owner->GetActorLocation() + Owner->GetActorTransform().TransformVectorNoScale(Offset);
	OutDown = -Owner->GetActorUpVector();
	return true;
}

EVoitureSurfaceType UVoitureSurfaceDetectionComponent::ResolveSurface(const FHitResult& Hit) const
{
	const UPhysicalMaterial* PhysMat = Hit.PhysMaterial.Get();
	if (!PhysMat)
	{
		return EVoitureSurfaceType::Unknown;
	}

	// Cache : la résolution TMap n'est faite qu'une fois par PhysicalMaterial.
	const TWeakObjectPtr<const UPhysicalMaterial> Key(PhysMat);
	if (const EVoitureSurfaceType* Cached = MaterialResolveCache.Find(Key))
	{
		return *Cached;
	}

	EVoitureSurfaceType Resolved = EVoitureSurfaceType::Unknown;
	if (const EVoitureSurfaceType* Found = MaterialToSurface.Find(const_cast<UPhysicalMaterial*>(PhysMat)))
	{
		Resolved = *Found;
	}
	MaterialResolveCache.Add(Key, Resolved);
	return Resolved;
}

const FVoitureSurfaceProfile& UVoitureSurfaceDetectionComponent::GetDominantProfile() const
{
	static const FVoitureSurfaceProfile DefaultProfile;
	const FVoitureSurfaceProfile* Profile = SurfaceProfiles.Find(DominantSurface);
	return Profile ? *Profile : DefaultProfile;
}

EVoitureSurfaceType UVoitureSurfaceDetectionComponent::GetSurfaceAtWheel(int32 WheelIndex) const
{
	return WheelSurfaces.IsValidIndex(WheelIndex) ? WheelSurfaces[WheelIndex] : EVoitureSurfaceType::Unknown;
}
