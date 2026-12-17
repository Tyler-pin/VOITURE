// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "VoitureGameModeBase.generated.h"

/**
 * GameMode de base : spawn du pawn voiture par défaut et réglages de session
 * (pas de HUD arcade, caméra cockpit seule, pause autorisée).
 */
UCLASS()
class VOITURESIM_API AVoitureGameModeBase : public AGameModeBase
{
	GENERATED_BODY()

public:
	AVoitureGameModeBase();
};
