// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "MirrorComponent.generated.h"

class UPlanarReflectionComponent;
class UPrimitiveComponent;

/**
 * Rétroviseurs à rendu temps réel (intérieur + latéraux).
 *
 * Chaque rétroviseur est un acteur/composant UPlanarReflectionComponent placé sur la
 * vitre du miroir. Ce composant les configure au démarrage et adapte dynamiquement
 * leur coût de rendu au framerate (les réflexions planaires sont chères : ~1 passe
 * scène chacune, ce qui triplerait le coût avec 3 miroirs sans régulation).
 */
UCLASS(ClassGroup = (VoitureSim), meta = (BlueprintSpawnableComponent))
class VOITURESIM_API UMirrorComponent : public UActorComponent
{
	GENERATED_BODY()

public:
	UMirrorComponent();

	/** Résolution cible par miroir (256 = net à courte distance, 512 = très net). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Rétroviseurs|Rendu", meta = (ClampMin = "64", ClampMax = "1024"))
	int32 DesiredResolution = 256;

	/** Screen percentage de la passe de réflexion (0-100) ; réduit automatiquement si le FPS chute. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Rétroviseurs|Rendu", meta = (ClampMin = "25", ClampMax = "100"))
	int32 ScreenPercentage = 75;

	/** Distance de rendu des réflexions (cm) : la route derrière suffit largement. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Rétroviseurs|Rendu", meta = (ClampMin = "1000"))
	float ReflectionDistance = 20000.0f;

	/** Roughness pré-filtrée : 0 = miroir parfait, 0.15 = verre légèrement texturé. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Rétroviseurs|Rendu", meta = (ClampMin = "0.0", ClampMax = "1.0"))
	float PrefilterRoughness = 0.1f;

	/** FPS sous lequel la qualité des réflexions dégrade (screen percentage -25). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Rétroviseurs|Rendu")
	float QualityDropFPS = 40.0f;

	/** FPS au-dessus duquel la qualité remonte. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Rétroviseurs|Rendu")
	float QualityRestoreFPS = 60.0f;

	/** Composants à masquer des réflexions (caméra, cibles IK, marqueurs de debug). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Rétroviseurs|Rendu")
	TArray<TObjectPtr<UPrimitiveComponent>> HiddenFromReflections;

	/** Configure tous les UPlanarReflectionComponent trouvés sous le propriétaire. */
	UFUNCTION(BlueprintCallable, Category = "Rétroviseurs")
	void ApplyToOwnerMirrors();

	virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override;

protected:
	virtual void BeginPlay() override;

private:
	/** Ramasse les composants de réflexion planaire attachés au propriétaire. */
	void CollectMirrors();

	UPROPERTY()
	TArray<TObjectPtr<UPlanarReflectionComponent>> Mirrors;

	float CurrentScreenPercentage = 75.0f;
	float FPSAverage = 60.0f;
	bool bQualityDropped = false;
};
