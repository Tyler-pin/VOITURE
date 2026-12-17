// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "VoitureGameModeBase.h"
#include "VoitureSim/Vehicle/VoitureVehiclePawn.h"

AVoitureGameModeBase::AVoitureGameModeBase()
{
	DefaultPawnClass = AVoitureVehiclePawn::StaticClass();
	bStartPlayersAsSpectators = false;
	bDelayedStart = false;
}
