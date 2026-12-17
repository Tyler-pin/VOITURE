// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "DashboardComponent.h"
#include "Components/MeshComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "VoitureSim/Vehicle/VoitureVehicleMovementComponent.h"

UDashboardComponent::UDashboardComponent()
{
	PrimaryComponentTick.bCanEverTick = true;
	PrimaryComponentTick.TickGroup = TG_PostUpdateWork; // affiche l'état le plus frais possible
}

void UDashboardComponent::BindToMesh(UMeshComponent* Mesh)
{
	GaugeMaterials.Reset();
	if (!Mesh)
	{
		return;
	}

	// Crée une MID par slot matériau du maillage : le tableau de bord est entièrement
	// piloté par paramètres, aucune modification de blueprint n'est requise au runtime.
	const int32 MaterialCount = Mesh->GetNumMaterials();
	for (int32 Index = 0; Index < MaterialCount; ++Index)
	{
		if (UMaterialInterface* Base = Mesh->GetMaterial(Index))
		{
			if (UMaterialInstanceDynamic* MID = Mesh->CreateAndSetMaterialInstanceDynamicFromMaterial(Index, Base))
			{
				GaugeMaterials.Add(MID);
			}
		}
	}
}

bool UDashboardComponent::BindToOwnerMesh()
{
	AActor* Owner = GetOwner();
	if (!Owner)
	{
		return false;
	}

	UMeshComponent* Mesh = nullptr;

	// Recherche par nom dans la hiérarchie des composants attachés.
	TArray<UMeshComponent*> MeshComponents;
	Owner->GetComponents<UMeshComponent>(MeshComponents);
	for (UMeshComponent* Candidate : MeshComponents)
	{
		if (Candidate->GetFName() == DashboardMeshName)
		{
			Mesh = Candidate;
			break;
		}
	}

	if (!Mesh && MeshComponents.Num() > 0)
	{
		Mesh = MeshComponents[0]; // repli : premier maillage trouvé
	}

	BindToMesh(Mesh);
	return GaugeMaterials.Num() > 0;
}

void UDashboardComponent::ToggleLeftTurnSignal()
{
	bLeftSignal = !bLeftSignal;
	if (bLeftSignal)
	{
		bRightSignal = false;
	}
}

void UDashboardComponent::ToggleRightTurnSignal()
{
	bRightSignal = !bRightSignal;
	if (bRightSignal)
	{
		bLeftSignal = false;
	}
}

void UDashboardComponent::TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction)
{
	Super::TickComponent(DeltaTime, TickType, ThisTickFunction);

	if (!Movement)
	{
		AActor* Owner = GetOwner();
		Movement = Owner ? Owner->FindComponentByClass<UVoitureVehicleMovementComponent>() : nullptr;
		if (!Movement)
		{
			return;
		}
	}

	if (GaugeMaterials.Num() == 0)
	{
		BindToOwnerMesh();
		if (GaugeMaterials.Num() == 0)
		{
			return;
		}
	}

	// -------------------------------------------------- Lecture des états
	const float SpeedKMH = Movement->GetSpeedKMH();
	const float RPM01 = Movement->GetNormalizedRPM();
	const int32 Gear = Movement->GetCurrentGear();
	const bool bReverse = Movement->IsInReverse();
	const bool bHandbrake = Movement->GetHandbrake() > 0.5f;

	// Voyant huile : verrouillé si le régime reste au-delà de la zone rouge trop longtemps.
	if (Movement->GetEngineRPM() > OilWarningRPMThreshold)
	{
		bOilWarningLatched = true;
	}
	else if (Movement->GetEngineRPM() < Movement->IdleRPM + 200.0f)
	{
		bOilWarningLatched = false;
	}

	// ------------------------------------------------- Clignotants (1,5 Hz)
	TurnSignalClock += DeltaTime;
	const float SignalPhase = FMath::Frac(TurnSignalClock / FMath::Max(TurnSignalPeriod, 0.05f));
	const float SignalOn = (SignalPhase < 0.5f) ? 1.0f : 0.0f;

	// ------------------------------------------------ Écriture des MID
	for (UMaterialInstanceDynamic* MID : GaugeMaterials)
	{
		if (!MID)
		{
			continue;
		}
		MID->SetScalarParameterValue(TEXT("SpeedKMH"), SpeedKMH);
		MID->SetScalarParameterValue(TEXT("RPM01"), RPM01);
		MID->SetScalarParameterValue(TEXT("GearDisplay"), static_cast<float>(Gear));
		MID->SetScalarParameterValue(TEXT("Throttle01"), Movement->GetThrottleInput());
		MID->SetScalarParameterValue(TEXT("bABSActive"), Movement->IsABSActive() ? 1.0f : 0.0f);
		MID->SetScalarParameterValue(TEXT("bHandbrakeOn"), bHandbrake ? 1.0f : 0.0f);
		MID->SetScalarParameterValue(TEXT("bReverseOn"), bReverse ? 1.0f : 0.0f);
		MID->SetScalarParameterValue(TEXT("bOilWarning"), bOilWarningLatched ? 1.0f : 0.0f);
		MID->SetScalarParameterValue(TEXT("TurnSignalLeft"), bLeftSignal ? SignalOn : 0.0f);
		MID->SetScalarParameterValue(TEXT("TurnSignalRight"), bRightSignal ? SignalOn : 0.0f);
	}
}
