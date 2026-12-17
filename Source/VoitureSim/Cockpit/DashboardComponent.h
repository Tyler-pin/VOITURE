// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "DashboardComponent.generated.h"

class UMaterialInstanceDynamic;
class UMeshComponent;
class UVoitureVehicleMovementComponent;

/**
 * Tableau de bord interactif et animé.
 *
 * Le composant crée des Material Instances Dynamic sur le maillage du tableau de bord
 * et met à jour chaque frame les paramètres attendus par les matériaux de jauges :
 *
 *   "SpeedKMH"        : vitesse réelle en km/h (écran numérique ou échelle)
 *   "RPM01"           : régime normalisé [0,1] (rotation d'aiguille ou barre)
 *   "GearDisplay"     : rapport affiché (-1 = R, 0 = N, 1..N)
 *   "Throttle01"      : position accélérateur (rétroéclairage charge)
 *   "bABSActive"      : voyant ABS (1 = allumé)
 *   "bHandbrakeOn"    : voyant frein à main (!)
 *   "bReverseOn"      : voyant marche arrière
 *   "bOilWarning"     : voyant huile (simulé : pression basse à haut régime prolongé)
 *   "TurnSignalPhase" : phase du clignotant [0,1] (gauche+droite partagées par index)
 *
 * Le rendu (aiguilles en Rotation, voyants Émissif, écrans numériques) est fait dans
 * les matériaux — voir Docs/02_MATERIALS_PBR.md, section "Tableau de bord".
 */
UCLASS(ClassGroup = (VoitureSim), meta = (BlueprintSpawnableComponent))
class VOITURESIM_API UDashboardComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UDashboardComponent();

	/** Composant de mouvement à observer (auto-résolu sur le propriétaire si null). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Tableau de bord|Sources")
	TObjectPtr<UVoitureVehicleMovementComponent> Movement;

	/** Nom du composant maillage portant les matériaux de jauges ("DashboardMesh" par défaut). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Tableau de bord|Rendu")
	FName DashboardMeshName = TEXT("DashboardMesh");

	/** Lie le composant et crée les MID sur tous les matériaux du maillage. */
	UFUNCTION(BlueprintCallable, Category = "Tableau de bord")
	void BindToMesh(UMeshComponent* Mesh);

	/** Lie automatiquement le maillage nommé DashboardMeshName du propriétaire. */
	UFUNCTION(BlueprintCallable, Category = "Tableau de bord")
	bool BindToOwnerMesh();

	/** Déclenche l'indicateur du clignotant gauche (toggle). */
	UFUNCTION(BlueprintCallable, Category = "Tableau de bord")
	void ToggleLeftTurnSignal();

	/** Déclenche l'indicateur du clignotant droit (toggle). */
	UFUNCTION(BlueprintCallable, Category = "Tableau de bord")
	void ToggleRightTurnSignal();

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

private:
	/** Vitesse à laquelle le voyant huile s'allume (surcharge thermique simulée). */
	UPROPERTY(EditAnywhere, Category = "Tableau de bord", meta = (ClampMin = "1.0"))
	float OilWarningRPMThreshold = 6800.0f;

	/** Période du clignotant (s) — norme européenne ~ 1,5 Hz. */
	UPROPERTY(EditAnywhere, Category = "Tableau de bord")
	float TurnSignalPeriod = 0.65f;

	UPROPERTY()
	TArray<TObjectPtr<UMaterialInstanceDynamic>> GaugeMaterials;

	float TurnSignalClock = 0.0f;
	bool bLeftSignal = false;
	bool bRightSignal = false;
	bool bOilWarningLatched = false;
};
