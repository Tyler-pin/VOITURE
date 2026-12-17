// Copyright (c) 2025 VoitureSim. Tous droits réservés.

#include "VoitureVehiclePawn.h"
#include "VoitureVehicleMovementComponent.h"
#include "VoitureSurfaceDetectionComponent.h"
#include "CockpitCameraComponent.h"
#include "DashboardComponent.h"
#include "DriverHandsComponent.h"
#include "MirrorComponent.h"
#include "EngineAudioComponent.h"
#include "Camera/CameraComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/PlanarReflectionComponent.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "InputActionValue.h"
#include "InputMappingContext.h"
#include "InputAction.h"
#include "InputModifiers.h"
#include "GameFramework/PlayerController.h"
#include "Engine/LocalPlayer.h"

AVoitureVehiclePawn::AVoitureVehiclePawn()
{
	PrimaryActorTick.bCanEverTick = true;

	// Le composant de mouvement Chaos de base est remplacé par notre variante réaliste.
	UVoitureVehicleMovementComponent* MovementCDO = CreateDefaultSubobject<UVoitureVehicleMovementComponent>(TEXT("VoitureMovement"));
	SetVehicleMovementComponent(MovementCDO);
	VoitureMovement = MovementCDO;

	// ----------------------------------------------------------- Habitacle
	CockpitMesh = CreateDefaultSubobject<USkeletalMeshComponent>(TEXT("DashboardMesh"));
	CockpitMesh->SetupAttachment(GetMesh());
	CockpitMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision); // l'habitacle n'interagit pas avec la route
	CockpitMesh->bCastDynamicShadow = false; // le châssis projette déjà les ombres extérieures
	CockpitMesh->SetVisibility(true);

	CockpitCamera = CreateDefaultSubobject<UCockpitCameraComponent>(TEXT("CockpitCamera"));
	CockpitCamera->SetupAttachment(CockpitMesh, TEXT("EyeSocket"));
	CockpitCamera->bAutoActivate = true;

	Surfaces = CreateDefaultSubobject<UVoitureSurfaceDetectionComponent>(TEXT("Surfaces"));
	Dashboard = CreateDefaultSubobject<UDashboardComponent>(TEXT("Dashboard"));
	Hands = CreateDefaultSubobject<UDriverHandsComponent>(TEXT("Hands"));
	Mirrors = CreateDefaultSubobject<UMirrorComponent>(TEXT("Mirrors"));
	EngineAudio = CreateDefaultSubobject<UEngineAudioComponent>(TEXT("EngineAudio"));
}

void AVoitureVehiclePawn::BeginPlay()
{
	Super::BeginPlay();

	BuildInputAssets();
}

void AVoitureVehiclePawn::PossessedBy(AController* NewController)
{
	Super::PossessedBy(NewController);
	PushMappingContext();
}

void AVoitureVehiclePawn::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	// Liaison tardive des sous-systèmes habitacle (les MID et sockets sont prêts après BeginPlay).
	if (Dashboard)
	{
		Dashboard->Movement = VoitureMovement;
	}
	if (Hands)
	{
		Hands->Movement = VoitureMovement;
	}
}

void AVoitureVehiclePawn::BuildInputAssets()
{
	// --- Actions -----------------------------------------------------------
	IA_Throttle = NewObject<UInputAction>(this, TEXT("IA_Throttle"));
	IA_Throttle->ValueType = EInputActionValueType::Axis1D;

	IA_Brake = NewObject<UInputAction>(this, TEXT("IA_Brake"));
	IA_Brake->ValueType = EInputActionValueType::Axis1D;

	IA_Steer = NewObject<UInputAction>(this, TEXT("IA_Steer"));
	IA_Steer->ValueType = EInputActionValueType::Axis1D;

	IA_Handbrake = NewObject<UInputAction>(this, TEXT("IA_Handbrake"));
	IA_Handbrake->ValueType = EInputActionValueType::Boolean;

	IA_ShiftUp = NewObject<UInputAction>(this, TEXT("IA_ShiftUp"));
	IA_ShiftDown = NewObject<UInputAction>(this, TEXT("IA_ShiftDown"));
	IA_Reverse = NewObject<UInputAction>(this, TEXT("IA_Reverse"));
	IA_ToggleGearbox = NewObject<UInputAction>(this, TEXT("IA_ToggleGearbox"));
	IA_LeftTurnSignal = NewObject<UInputAction>(this, TEXT("IA_LeftTurnSignal"));
	IA_RightTurnSignal = NewObject<UInputAction>(this, TEXT("IA_RightTurnSignal"));

	// --- Mapping context ---------------------------------------------------
	DefaultMappingContext = NewObject<UInputMappingContext>(this, TEXT("IMC_Voiture"));

	auto Map = [this](const UInputAction* Action, const FKey Key, bool bNegate = false, bool bSwizzle = false)
	{
		FEnhancedActionKeyMapping& Mapping = DefaultMappingContext->MapKey(Action, Key);
		if (bNegate)
		{
			Mapping.Modifiers.Add(NewObject<UInputModifierNegate>(this));
		}
		if (bSwizzle)
		{
			// Les touches ZQSD/frappes verticales renvoient un axe Y : on le ramène sur X.
			UInputModifierSwizzleAxis* Swizzle = NewObject<UInputModifierSwizzleAxis>(this);
			Swizzle->Order = EInputAxisSwizzle::YXZ;
			Mapping.Modifiers.Add(Swizzle);
		}
	};

	// Accélérateur / frein (W/S, Z AZERTY, haut/bas).
	Map(IA_Throttle, EKeys::W);
	Map(IA_Throttle, EKeys::Up);
	Map(IA_Throttle, EKeys::Z); // AZERTY : Z remplace W
	Map(IA_Brake, EKeys::S);
	Map(IA_Brake, EKeys::Down);

	// Braquage (A/D QWERTY, gauche/droite) : la gauche est négative.
	// AZERTY : utiliser les flèches gauche/droite ou remapper (Docs/01_SETUP_SCENE.md §6).
	Map(IA_Steer, EKeys::D);
	Map(IA_Steer, EKeys::Right);
	Map(IA_Steer, EKeys::A, /*bNegate*/ true);
	Map(IA_Steer, EKeys::Left, /*bNegate*/ true);

	// Frein à main, rapports (E/Q), marche arrière, mode boîte, clignotants.
	Map(IA_Handbrake, EKeys::SpaceBar);
	Map(IA_ShiftUp, EKeys::E);
	Map(IA_ShiftDown, EKeys::Q);
	Map(IA_Reverse, EKeys::R);
	Map(IA_ToggleGearbox, EKeys::G);
	Map(IA_LeftTurnSignal, EKeys::Comma);
	Map(IA_RightTurnSignal, EKeys::Period);
}

void AVoitureVehiclePawn::PushMappingContext()
{
	if (!DefaultMappingContext)
	{
		return;
	}

	if (const APlayerController* PC = Cast<APlayerController>(Controller))
	{
		if (const ULocalPlayer* LocalPlayer = PC->GetLocalPlayer())
		{
			if (UEnhancedInputLocalPlayerSubsystem* Subsystem =
				LocalPlayer->GetSubsystem<UEnhancedInputLocalPlayerSubsystem>())
			{
				Subsystem->AddMappingContext(DefaultMappingContext, /*Priority*/ 0);
			}
		}
	}
}

void AVoitureVehiclePawn::SetupPlayerInputComponent(UInputComponent* PlayerInputComponent)
{
	Super::SetupPlayerInputComponent(PlayerInputComponent);

	UEnhancedInputComponent* EnhancedInput = Cast<UEnhancedInputComponent>(PlayerInputComponent);
	if (!EnhancedInput)
	{
		return;
	}

	EnhancedInput->BindAction(IA_Throttle, ETriggerEvent::Triggered, this, &AVoitureVehiclePawn::OnThrottle);
	EnhancedInput->BindAction(IA_Brake, ETriggerEvent::Triggered, this, &AVoitureVehiclePawn::OnBrake);
	EnhancedInput->BindAction(IA_Steer, ETriggerEvent::Triggered, this, &AVoitureVehiclePawn::OnSteer);
	EnhancedInput->BindAction(IA_Handbrake, ETriggerEvent::Started, this, &AVoitureVehiclePawn::OnHandbrake);
	EnhancedInput->BindAction(IA_Handbrake, ETriggerEvent::Completed, this, &AVoitureVehiclePawn::OnHandbrake);
	EnhancedInput->BindAction(IA_ShiftUp, ETriggerEvent::Started, this, &AVoitureVehiclePawn::OnShiftUp);
	EnhancedInput->BindAction(IA_ShiftDown, ETriggerEvent::Started, this, &AVoitureVehiclePawn::OnShiftDown);
	EnhancedInput->BindAction(IA_Reverse, ETriggerEvent::Started, this, &AVoitureVehiclePawn::OnReverse);
	EnhancedInput->BindAction(IA_ToggleGearbox, ETriggerEvent::Started, this, &AVoitureVehiclePawn::OnToggleGearbox);
	EnhancedInput->BindAction(IA_LeftTurnSignal, ETriggerEvent::Started, this, &AVoitureVehiclePawn::OnLeftTurnSignal);
	EnhancedInput->BindAction(IA_RightTurnSignal, ETriggerEvent::Started, this, &AVoitureVehiclePawn::OnRightTurnSignal);
}

// --------------------------------------------------------------- Handlers

void AVoitureVehiclePawn::OnThrottle(const FInputActionValue& Value)
{
	if (VoitureMovement)
	{
		VoitureMovement->ApplyThrottleInput(Value.Get<float>());
	}
}

void AVoitureVehiclePawn::OnBrake(const FInputActionValue& Value)
{
	if (VoitureMovement)
	{
		VoitureMovement->ApplyBrakeInput(Value.Get<float>());
	}
}

void AVoitureVehiclePawn::OnSteer(const FInputActionValue& Value)
{
	if (VoitureMovement)
	{
		VoitureMovement->ApplySteeringInput(Value.Get<float>());
	}
}

void AVoitureVehiclePawn::OnHandbrake(const FInputActionValue& Value)
{
	if (VoitureMovement)
	{
		VoitureMovement->ApplyHandbrakeInput(Value.Get<bool>() ? 1.0f : 0.0f);
	}
}

void AVoitureVehiclePawn::OnShiftUp(const FInputActionValue& /*Value*/)
{
	if (VoitureMovement)
	{
		VoitureMovement->ShiftUp();
	}
}

void AVoitureVehiclePawn::OnShiftDown(const FInputActionValue& /*Value*/)
{
	if (VoitureMovement)
	{
		VoitureMovement->ShiftDown();
	}
}

void AVoitureVehiclePawn::OnReverse(const FInputActionValue& /*Value*/)
{
	if (VoitureMovement)
	{
		VoitureMovement->EngageReverse();
	}
}

void AVoitureVehiclePawn::OnToggleGearbox(const FInputActionValue& /*Value*/)
{
	if (VoitureMovement)
	{
		VoitureMovement->ToggleGearboxMode();
	}
}

void AVoitureVehiclePawn::OnLeftTurnSignal(const FInputActionValue& /*Value*/)
{
	if (Dashboard)
	{
		Dashboard->ToggleLeftTurnSignal();
	}
}

void AVoitureVehiclePawn::OnRightTurnSignal(const FInputActionValue& /*Value*/)
{
	if (Dashboard)
	{
		Dashboard->ToggleRightTurnSignal();
	}
}
