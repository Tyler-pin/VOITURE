// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Info.h"
#include "GoldenHourLightingManager.generated.h"

class ADirectionalLight;
class ASkyLight;
class AExponentialHeightFog;
class AVolumetricCloud;

/**
 * Gestionnaire d'éclairage "heure dorée" (fin d'après-midi méditerranéen).
 *
 * Placé une fois par niveau, il configure — et peut faire dériver lentement — le soleil :
 *  - élévation basse (5-15°) et couleur chaude ;
 *  - sky light HDRI assortie (bounced light ambiant orange/bleu) ;
 *  - brouillard exponentiel léger pour la profondeur atmosphérique ;
 *  - nuages volumétriques éclairés rasants.
 *
 * L'exposition et le grading restent maîtrisés par le PostProcessVolume (Docs/03_POST_PROCESS.md) :
 * ce gestionnaire ne touche qu'aux sources de lumière et au média atmosphérique.
 */
UCLASS(Blueprintable)
class VOITURESIM_API AGoldenHourLightingManager : public AInfo
{
	GENERATED_BODY()

public:
	AGoldenHourLightingManager();

	// ------------------------------------------------------------- Références
	/** Soleil directionnel principal (ombres contact + VMSS). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Références")
	TObjectPtr<ADirectionalLight> Sun;

	/** Sky light HDRI (lumière ambiante + réflexions lointaines Lumen). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Références")
	TObjectPtr<ASkyLight> Sky;

	/** Brouillard exponentiel (profondeur atmosphérique). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Références")
	TObjectPtr<AExponentialHeightFog> Fog;

	/** Nuages volumétriques (optionnels, éclairage rasant au coucher). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Références")
	TObjectPtr<AVolumetricCloud> Clouds;

	// ------------------------------------------------------------- Réglages
	/** Élévation solaire au début de la séquence (deg, 0 = horizon). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Heure dorée", meta = (ClampMin = "0.0", ClampMax = "30.0"))
	float StartSunElevationDeg = 12.0f;

	/** Élévation solaire à la fin de la dérive (le soleil descend vers l'horizon). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Heure dorée", meta = (ClampMin = "0.0", ClampMax = "30.0"))
	float EndSunElevationDeg = 4.0f;

	/** Azimut solaire (deg). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Heure dorée")
	float SunAzimuthDeg = 235.0f;

	/** Durée de la dérive soleil → horizon (0 = figé). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Heure dorée", meta = (ClampMin = "0.0"))
	float DriftDurationSeconds = 0.0f;

	/** Couleur du soleil en début de séquence (chaude mais blanche au centre). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Heure dorée")
	FLinearColor StartSunColor = FLinearColor(1.0f, 0.82f, 0.58f);

	/** Couleur du soleil en fin de séquence (orange prononcé). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Heure dorée")
	FLinearColor EndSunColor = FLinearColor(1.0f, 0.62f, 0.32f);

	/** Intensité du soleil en lux (fin d'après-midi ≈ 10 000-20 000 lux). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Heure dorée", meta = (ClampMin = "1000.0"))
	float SunIntensityLux = 15000.0f;

	/** Densité du brouillard exponentiel (léger : la route reste lisible à 2 km). */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Éclairage|Atmosphère")
	float FogDensity = 0.0045f;

	/** Mise en scène immédiate (appelée au début, puis à chaque dérive). */
	UFUNCTION(BlueprintCallable, Category = "Éclairage")
	void ApplyGoldenHour(float Alpha01);

protected:
	virtual void BeginPlay() override;

public:
	virtual void Tick(float DeltaSeconds) override;

private:
	/** Couleur interpolée du soleil pour un point de la dérive. */
	FLinearColor InterpSunColor(float Alpha01) const;

	float ElapsedDrift = 0.0f;
};
