package main

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	aicredential "github.com/nasef6464/almeaago/internal/ai/credential"
	aiprovider "github.com/nasef6464/almeaago/internal/ai/provider"
	airepo "github.com/nasef6464/almeaago/internal/ai/repository/postgres"
	aihttp "github.com/nasef6464/almeaago/internal/ai/transport/http"
	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessmentcatalog "github.com/nasef6464/almeaago/internal/assessment/catalog"
	assessmentrepo "github.com/nasef6464/almeaago/internal/assessment/repository/postgres"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
	tapprovider "github.com/nasef6464/almeaago/internal/commerce/provider/tap"
	commercerepo "github.com/nasef6464/almeaago/internal/commerce/repository/postgres"
	commercehttp "github.com/nasef6464/almeaago/internal/commerce/transport/http"
	communicationapp "github.com/nasef6464/almeaago/internal/communication/application"
	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	communicationredis "github.com/nasef6464/almeaago/internal/communication/infrastructure/redis"
	communicationprovider "github.com/nasef6464/almeaago/internal/communication/provider"
	emailprovider "github.com/nasef6464/almeaago/internal/communication/provider/identityemail"
	communicationrepo "github.com/nasef6464/almeaago/internal/communication/repository/postgres"
	communicationhttp "github.com/nasef6464/almeaago/internal/communication/transport/http"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	contentrepo "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	contenthttp "github.com/nasef6464/almeaago/internal/content/transport/http"
	discoveryapp "github.com/nasef6464/almeaago/internal/discovery/application"
	discoveryhttp "github.com/nasef6464/almeaago/internal/discovery/transport/http"
	"github.com/nasef6464/almeaago/internal/identity/application"
	googleprovider "github.com/nasef6464/almeaago/internal/identity/provider/google"
	whatsappprovider "github.com/nasef6464/almeaago/internal/identity/provider/whatsapp"
	identityrepo "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	identityhttp "github.com/nasef6464/almeaago/internal/identity/transport/http"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learningnavigation "github.com/nasef6464/almeaago/internal/learning/navigation"
	learningrepo "github.com/nasef6464/almeaago/internal/learning/repository/postgres"
	learninghttp "github.com/nasef6464/almeaago/internal/learning/transport/http"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	localprovider "github.com/nasef6464/almeaago/internal/media/provider/local"
	r2provider "github.com/nasef6464/almeaago/internal/media/provider/r2"
	mediarepo "github.com/nasef6464/almeaago/internal/media/repository/postgres"
	mediahttp "github.com/nasef6464/almeaago/internal/media/transport/http"
	operationsapp "github.com/nasef6464/almeaago/internal/operations/application"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	operationshttp "github.com/nasef6464/almeaago/internal/operations/transport/http"
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	orgrepo "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	organizationshttp "github.com/nasef6464/almeaago/internal/organizations/transport/http"
	parentapp "github.com/nasef6464/almeaago/internal/parents/application"
	parentrepo "github.com/nasef6464/almeaago/internal/parents/repository/postgres"
	parentshttp "github.com/nasef6464/almeaago/internal/parents/transport/http"
	"github.com/nasef6464/almeaago/internal/platform/cache"
	"github.com/nasef6464/almeaago/internal/platform/config"
	"github.com/nasef6464/almeaago/internal/platform/database"
	"github.com/nasef6464/almeaago/internal/platform/httpguard"
	"github.com/nasef6464/almeaago/internal/platform/httpserver"
	"github.com/nasef6464/almeaago/internal/platform/observability"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	questionrepo "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	questionhttp "github.com/nasef6464/almeaago/internal/questionbank/transport/http"
	questionformula "github.com/nasef6464/almeaago/internal/questionbank/validation/formula"
	realtimeapp "github.com/nasef6464/almeaago/internal/realtime/application"
	realtimeredis "github.com/nasef6464/almeaago/internal/realtime/infrastructure/redis"
	realtimerepo "github.com/nasef6464/almeaago/internal/realtime/repository/postgres"
	realtimehttp "github.com/nasef6464/almeaago/internal/realtime/transport/http"
	reportingapp "github.com/nasef6464/almeaago/internal/reporting/application"
	reportingrepo "github.com/nasef6464/almeaago/internal/reporting/repository/postgres"
	reportinghttp "github.com/nasef6464/almeaago/internal/reporting/transport/http"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
	rewardsrepo "github.com/nasef6464/almeaago/internal/rewards/repository/postgres"
	rewardshttp "github.com/nasef6464/almeaago/internal/rewards/transport/http"
	taxonomyapp "github.com/nasef6464/almeaago/internal/taxonomy/application"
	taxonomyrepo "github.com/nasef6464/almeaago/internal/taxonomy/repository/postgres"
	taxonomyhttp "github.com/nasef6464/almeaago/internal/taxonomy/transport/http"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		slog.Error("configuration_error", "error", err)
		os.Exit(1)
	}

	logger := observability.NewLogger(cfg.LogLevel)
	observability.LogMemoryBudget(logger, "api")
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	observability.StartMemoryReturner(ctx, logger)

	db, err := database.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		logger.Error("postgres_startup_failed", "error", err)
		os.Exit(1)
	}
	defer db.Close()

	// Start core HTTP flows during a Redis outage; realtime still needs Redis.
	redisClient, err := cache.OpenOptional(cfg.RedisURL)
	if err != nil {
		logger.Error("redis_config_invalid", "error", err)
		os.Exit(1)
	}
	if pingErr := redisClient.Ping(ctx).Err(); pingErr != nil {
		logger.Warn("redis_unavailable_at_startup_continuing")
	}
	defer redisClient.Close()

	server, rewardsService := buildServerWithProbe(ctx, true, cfg, logger, db, redisClient)
	go func() {
		processRewardsOutbox := func() {
			stats, err := rewardsService.ProcessPendingOutbox(ctx, 50)
			if err != nil || stats.DeadLettered > 0 {
				// Record sanitized operational counts rather than raw payloads or SQL errors.
				logger.Warn("rewards_outbox_incomplete", "failed", err != nil, "picked", stats.Picked, "processed", stats.Processed, "retry", stats.PendingRetry, "dead_letter", stats.DeadLettered)
			}
		}
		processRewardsOutbox()
		ticker := time.NewTicker(10 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				processRewardsOutbox()
			}
		}
	}()
	go func() {
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("api_failed", "error", err)
			stop()
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = server.Shutdown(shutdownCtx)
}

func buildServerWithProbe(probeContext context.Context, startProbe bool, cfg config.Config, logger *slog.Logger, db *pgxpool.Pool, redisClient *redis.Client) (*http.Server, *rewardsapp.Service) {
	// Keep the admission validator shared between the questionbank and operations.
	validator, err := questionformula.NewApprovalValidator(cfg.FormulaApprovalWorkerPath, 5*time.Second)
	if err != nil {
		logger.Error("formula_approval_config_invalid")
		os.Exit(1)
	}
	if startProbe {
		validator.StartStartupProbe(probeContext)
	}

	auditWriter := operationsrepo.NewAuditWriter()
	operationsReadRepository := operationsrepo.NewRepository(db, redisClient, auditWriter)
	operationsService := operationsapp.NewService(operationsReadRepository, operationsapp.Config{
		FormulaStartupProbe: validator.StartupProbeStatus,
		Integrations: []operations.IntegrationCheck{
			{ID: "r2", Configured: cfg.R2AccountID != "" && cfg.R2Bucket != "" && cfg.R2PrivateBucket != "" && !strings.EqualFold(cfg.R2PrivateBucket, cfg.R2Bucket) && cfg.R2AccessKeyID != "" && cfg.R2SecretAccessKey != "", Detail: "Cloudflare R2 media storage"},
			{ID: "cloudinary", Configured: cfg.CloudinaryCloudName != "" && cfg.CloudinaryAPIKey != "" && cfg.CloudinaryAPISecret != "", Detail: "Cloudinary media storage"},
			{ID: "tap", Configured: strings.TrimSpace(os.Getenv("TAP_SECRET_KEY")) != "" || strings.TrimSpace(os.Getenv("TAP_API_KEY")) != "", Detail: "Tap payment provider"},
			{ID: "email", Configured: cfg.EmailConfigured(), Detail: "Notification email provider"},
			{ID: "whatsapp", Configured: strings.TrimSpace(cfg.WhatsAppProvider) != "", Detail: "Notification WhatsApp provider"},
			{ID: "ai_remote", Configured: cfg.GeminiAPIKey != "" || cfg.OpenRouterAPIKey != "" || cfg.QwenAPIKey != "" || cfg.DeepSeekAPIKey != "" || cfg.OpenAIAPIKey != "", Detail: "Remote AI provider credentials"},
			{ID: "google_oauth", Configured: cfg.GoogleClientID != "" && cfg.GoogleClientSecret != "" && cfg.GoogleRedirectURI != "", Detail: "Google OAuth"},
		},
		Environment:        cfg.Environment,
		ReleaseSHA:         strings.TrimSpace(os.Getenv("APP_RELEASE_SHA")),
		DeploymentProvider: strings.TrimSpace(os.Getenv("DEPLOYMENT_PROVIDER")),
		SentryConfigured:   strings.TrimSpace(os.Getenv("SENTRY_DSN")) != "",
		OTelConfigured:     strings.TrimSpace(os.Getenv("OTEL_EXPORTER_OTLP_ENDPOINT")) != "",
		Metrics:            observability.DefaultHTTPMetrics,
	})
	reportRepository := reportingrepo.NewReportRepository(db)
	syntheticIntelligencePreview := false
	if db != nil && cfg.Environment == "development" && os.Getenv("ALLOW_SEED") == "true" && os.Getenv("INTELLIGENCE_SYNTHETIC_PREVIEW") == "1" {
		host := net.ParseIP(db.Config().ConnConfig.Host)
		syntheticIntelligencePreview = host != nil && host.IsLoopback()
	}
	reportService := reportingapp.NewService(reportRepository, reportingapp.WithGoalCoverageShadowEnabled(cfg.GoalCoverageShadowEnabled), reportingapp.WithSyntheticIntelligencePreview(syntheticIntelligencePreview))
	organizationScopes := orgrepo.NewAdminScopeWriter()
	contentAdminScopes := contentrepo.NewAdminScopeWriter(auditWriter)
	identityRepository := identityrepo.NewWithContentScopes(db, organizationScopes, contentAdminScopes)
	adminDirectory := reportingrepo.NewAdminUserDirectory(db)
	directorDirectory := reportingrepo.NewSchoolDirectorDirectory(db)

	contentRepository := contentrepo.New(db, auditWriter, redisClient)
	organizationsRepository := orgrepo.New(db, auditWriter, identityRepository)
	authorScope := contentapp.NewCombinedAuthorScope(contentRepository, organizationsRepository)
	taxonomyRepository := taxonomyrepo.New(db, redisClient)
	commerceRepository := commercerepo.New(db, auditWriter, organizationsRepository)
	commerceService := commerceapp.NewService(commerceRepository, contentRepository, taxonomyRepository, organizationsRepository)
	communicationRepository := communicationrepo.New(db, auditWriter)
	communicationRealtime := communicationredis.New(redisClient)
	communicationService := communicationapp.NewServiceWithRealtime(
		communicationRepository,
		identityRepository,
		communicationRealtime,
	).WithPreviewSigningKey(cfg.ClassroomPINSecret)
	checkoutMode := commerce.GatewayManualReview
	switch strings.ToLower(strings.TrimSpace(os.Getenv("COMMERCE_PAYMENT_GATEWAY_MODE"))) {
	case string(commerce.GatewayWebhook):
		checkoutMode = commerce.GatewayWebhook
	case string(commerce.GatewayPaymentLink):
		checkoutMode = commerce.GatewayPaymentLink
	}
	tapSecretKey := strings.TrimSpace(os.Getenv("TAP_SECRET_KEY"))
	if tapSecretKey == "" {
		tapSecretKey = strings.TrimSpace(os.Getenv("TAP_API_KEY"))
	}
	tapRedirectBase := strings.TrimSpace(os.Getenv("TAP_REDIRECT_URL"))
	if tapRedirectBase == "" {
		primaryOrigin := strings.TrimSpace(strings.Split(cfg.WebOrigin, ",")[0])
		tapRedirectBase = strings.TrimRight(primaryOrigin, "/") + "/checkout"
	}
	tapClient := tapprovider.New(tapprovider.Config{
		SecretKey:       tapSecretKey,
		WebhookURL:      strings.TrimSpace(os.Getenv("TAP_WEBHOOK_URL")),
		RedirectBaseURL: tapRedirectBase,
	})
	accessService := commerceapp.NewAccessService(commerceRepository, commerceRepository, organizationsRepository)
	checkoutService := commerceapp.NewCheckoutServiceWithProvider(commerceRepository, commerce.CheckoutPolicy{
		GatewayMode:  checkoutMode,
		ProviderCode: strings.TrimSpace(os.Getenv("COMMERCE_PAYMENT_PROVIDER_CODE")),
	}, contentRepository, tapClient)
	contentService := contentapp.NewServiceWithAuthorScope(contentRepository, authorScope, commerceService).
		WithAuthorNotifier(authorNotifier{comm: communicationService})
	organizationsService := orgapp.NewServiceWithOptions(organizationsRepository, orgapp.ServiceOptions{
		DirectorDirectory:       directorDirectory,
		PlatformTrainerResolver: contentRepository,
	})
	taxonomyService := taxonomyapp.NewService(taxonomyRepository)
	questionRepository := questionrepo.New(db, auditWriter)
	questionService := questionapp.NewServiceWithAuthorScope(questionRepository, authorScope).WithReviewerScope(contentRepository).
		WithAuthorNotifier(authorNotifier{comm: communicationService})
	// Always enforce admission, including when the optional worker is not
	// provisioned. Candidate formulas stay pending, plain questions do not
	// allocate a process, and published revisions are not rewritten.
	questionService.WithApprovalMathValidator(validator)
	classroomQuestionReader := questionapp.NewClassroomReader(questionRepository)
	contentService.WithCheckpointBank(questionService)

	// Public discovery is a read-only composition over Content, Question Bank and
	// the published Assessment catalog. It must never grant access to protected
	// content: it only returns bounded previews and canonical destinations.
	discoveryService := discoveryapp.NewService(contentRepository, questionRepository)
	discoveryHandler := discoveryhttp.New(discoveryService)
	publicArticlesHandler := discoveryhttp.NewArticles(discoveryapp.NewArticleService(contentRepository))
	publicMockCatalogHandler := assessmentcatalog.NewHandler(
		assessmentcatalog.NewService(assessmentcatalog.NewPostgres(db)),
	)
	schoolContractService := orgapp.NewSchoolContractService(organizationsRepository)
	schoolInquiryService := orgapp.NewSchoolInquiryService(organizationsRepository)
	realtimeRepository := realtimerepo.New(db, auditWriter)
	realtimeBroker := realtimeredis.New(redisClient)
	realtimeService := realtimeapp.NewService(
		realtimeRepository,
		organizationsRepository,
		classroomQuestionReader,
		realtimeBroker,
		cfg.ClassroomPINSecret,
	)
	learningRepository := learningrepo.New(db, auditWriter)
	aiRepository := airepo.New(db, auditWriter)
	aiProvider := aiprovider.New(aiprovider.Config{
		Timeout:          time.Duration(cfg.AIRequestTimeoutMS) * time.Millisecond,
		GeminiAPIKey:     cfg.GeminiAPIKey,
		OpenRouterAPIKey: cfg.OpenRouterAPIKey,
		QwenAPIKey:       cfg.QwenAPIKey,
		DeepSeekAPIKey:   cfg.DeepSeekAPIKey,
		OpenAIAPIKey:     cfg.OpenAIAPIKey,
		OllamaBaseURL:    cfg.OllamaBaseURL,
		OllamaModel:      cfg.OllamaModel,
		LMStudioBaseURL:  cfg.LMStudioBaseURL,
		LMStudioModel:    cfg.LMStudioModel,
	})
	aiService := aiapp.NewServiceWithOperations(aiRepository, learningRepository, questionRepository, aiProvider, operationsService, aiapp.Config{
		CacheTTL:             time.Duration(cfg.AIQuestionAssistantCacheMinutes) * time.Minute,
		InteractionTTL:       time.Duration(cfg.AIInteractionRetentionDays) * 24 * time.Hour,
		CircuitOpenFor:       time.Minute,
		ProviderChainTimeout: time.Duration(cfg.AIProviderChainTimeoutMS) * time.Millisecond,
		PerMinuteLimit:       cfg.AIQuestionAssistantPerMinute,
		MaxOutputTokens:      cfg.AIQuestionAssistantMaxOutputTokens,
		GlobalDailyLimit:     cfg.AIGlobalDailyLimit,
		UserDailyLimit:       cfg.AIUserDailyLimit,
	})
	learningService := learningapp.NewService(learningRepository, questionService).WithSyntheticCTTPreview(syntheticIntelligencePreview)
	masteryGoalService := learningapp.NewMasteryGoalService(learningRepository, taxonomyRepository)
	lessonProgressService := learningapp.NewLessonProgressService(learningRepository, contentRepository, contentService)
	sessionBookingService := learningapp.NewSessionBookingService(learningRepository)
	assessmentRepository := assessmentrepo.New(db, auditWriter)
	aiService.SetResultReviewReader(assessmentRepository)
	aiService.WithAssessmentGeneratorScope(contentRepository)
	if cfg.AIKeyEncryptionKey != "" {
		box, err := aicredential.NewBox(cfg.AIKeyEncryptionKey)
		if err != nil {
			logger.Error("ai_credential_cipher_invalid", "error", err)
			os.Exit(1)
		}
		aiService.WithProviderCredentials(aiRepository, box)
	}
	assessmentService := assessmentapp.NewService(assessmentRepository).
		WithAuthorNotifier(authorNotifier{comm: communicationService})
	assessmentAttemptService := assessmentapp.NewAttemptServiceWithLearningAndCommerce(assessmentRepository, learningService, commerceService)
	assessmentAssignmentService := assessmentapp.NewAssignmentService(assessmentRepository)
	assessmentPlacementService := assessmentapp.NewPlacementServiceWithCommerce(assessmentRepository, assessmentService, contentRepository, commerceService).WithCoursePlacementAuthority(contentService)
	assessmentSessionService := assessmentapp.NewSessionService(assessmentRepository, assessmentService)
	assessmentStudyPlanCatalog := assessmentapp.NewStudyPlanCatalog(assessmentRepository, commerceService)
	studyPlanService := learningapp.NewStudyPlanService(learningRepository, taxonomyRepository, contentRepository, assessmentStudyPlanCatalog)
	interventionService := learningapp.NewInterventionService(learningRepository, organizationsRepository, taxonomyRepository, studyPlanService).WithScheduleCommitments(realtimeRepository)
	mediaRepository := mediarepo.New(db, auditWriter)
	r2Client := r2provider.New(r2provider.Config{
		AccountID:       cfg.R2AccountID,
		Bucket:          cfg.R2Bucket,
		PrivateBucket:   cfg.R2PrivateBucket,
		PublicBaseURL:   cfg.R2PublicBaseURL,
		Endpoint:        cfg.R2Endpoint,
		AccessKeyID:     cfg.R2AccessKeyID,
		SecretAccessKey: cfg.R2SecretAccessKey,
	})
	// Uploads use one quarantine contract. R2 is production; the local
	// filesystem provider is development-only (config refuses it elsewhere).
	var mediaProvider mediaapp.Provider = r2Client
	var devMediaHandler http.Handler
	if cfg.MediaStorageProvider == "local" {
		localClient := localprovider.New(localprovider.Config{
			Dir: cfg.MediaLocalDir, BaseURL: cfg.MediaLocalBaseURL,
			Secret: cfg.MediaLocalSecret,
		})
		mediaProvider = localClient
		devMediaHandler = localClient.Handler()
		logger.Warn("dev_media_local_provider_enabled", "dir", cfg.MediaLocalDir)
	}
	mediaService := mediaapp.NewService(
		mediaRepository,
		mediaProvider,
		cfg.MediaMaxUploadBytes,
		time.Duration(cfg.MediaPresignTTLSeconds)*time.Second,
	)
	questionImportService := questionapp.NewImportService(
		questionRepository,
		mediaService,
		30*time.Minute,
	)
	questionImportService.SetScopeValidator(contentRepository)
	questionImportService.SetTaxonomySnapshotter(taxonomyService)

	whatsAppDelivery := whatsappprovider.NewWebhook(
		cfg.WhatsAppOTPEndpoint,
		cfg.WhatsAppOTPToken,
	)
	identityService := application.NewServiceWithOptions(identityRepository, application.ServiceOptions{
		EmailDelivery: emailprovider.New(communicationprovider.Config{
			EmailProvider:     cfg.EmailProvider,
			EmailFrom:         cfg.EmailFrom,
			ResendAPIKey:      cfg.ResendAPIKey,
			EmailWebhookURL:   cfg.EmailWebhookURL,
			EmailWebhookToken: cfg.EmailWebhookToken,
		}, cfg.WebOrigin, cfg.EmailConfigured()),
		WhatsAppDelivery: whatsAppDelivery,
		OTPPepper:        cfg.OTPPepper,
	})
	contentService.WithMediaPresigner(mediaService)
	coursesHandler := contenthttp.NewCourses(contentService, identityService)
	lessonsHandler := contenthttp.NewLessons(contentService, identityService)
	foundationHandler := contenthttp.NewFoundation(contentService, identityService)
	libraryHandler := contenthttp.NewLibrary(contentService, identityService)
	contentManagementHandler := contenthttp.NewManagementWithAnnouncements(
		contentService,
		identityService,
		contentapp.NewFontService(contentRepository),
		contentapp.NewHomepageService(contentRepository),
		contentapp.NewContactWidgetService(contentRepository),
		contentapp.NewAnnouncementService(contentRepository),
	)
	learningSpacesHandler := contenthttp.NewLearningSpaces(contentService, identityService)
	learningReviewHandler := learninghttp.NewReview(learningService, identityService)
	var goalCoverageService *learningapp.GoalCoverageService
	if cfg.GoalCoverageShadowEnabled {
		goalCoverageService = learningapp.NewGoalCoverageService(learningRepository)
	}
	masteryHandler := learninghttp.NewMasteryWithGoalCoverage(learningService, masteryGoalService, goalCoverageService, identityService, learningapp.NewGoalPolicyDraftService(learningRepository))
	lessonProgressHandler := learninghttp.NewLessonProgress(lessonProgressService, identityService)
	sessionBookingsHandler := learninghttp.NewSessionBookings(sessionBookingService, identityService)
	studyPlansHandler := learninghttp.NewStudyPlans(studyPlanService, identityService)
	interventionsHandler := learninghttp.NewInterventions(interventionService, identityService)
	learningEvidenceHandler := learninghttp.NewEvidenceHandler(learningapp.NewEvidenceService(learningRepository), identityService)
	communicationHandler := communicationhttp.NewWithRealtime(
		communicationService,
		identityService,
		communicationRealtime,
		communicationapp.NewLearningReminderService(communicationRepository),
	)
	reportingHandler := reportinghttp.New(reportService, identityService)
	operationsHandler := operationshttp.New(operationsService, identityService)
	aiHandler := aihttp.New(aiService, identityService, aihttp.Options{RateLimitRedis: redisClient})
	commerceHandler := commercehttp.NewWithProviderSecrets(
		commerceService,
		checkoutService,
		accessService,
		identityService,
		[]byte(strings.TrimSpace(os.Getenv("PAYMENT_WEBHOOK_SECRET"))),
		tapSecretKey,
	)
	rewardsRepository := rewardsrepo.New(db, auditWriter)
	rewardsService := rewardsapp.NewService(rewardsRepository)
	rewardsHandler := rewardshttp.New(rewardsService, identityService)
	rewardsSink := rewardsProducerAdapter{svc: rewardsService}
	learningService.WithRewards(rewardsSink)
	lessonProgressService.WithRewards(rewardsSink)
	assessmentAttemptService.WithRewards(rewardsSink)
	taxonomyHandler := taxonomyhttp.New(taxonomyService, identityService)
	assessmentHandler := assessmenthttp.NewWithDistribution(assessmentService, identityService, assessmentAssignmentService, assessmentPlacementService, assessmentAttemptService)
	quizzesHandler := assessmenthttp.NewQuizzes(assessmentapp.NewCompletionService(assessmentRepository), identityService, assessmentAttemptService)
	assessmentAttemptsHandler := assessmenthttp.NewAttempts(assessmentAttemptService, identityService, assessmentapp.NewSelfQuizService(assessmentRepository))
	assessmentAssignmentsHandler := assessmenthttp.NewAssignments(assessmentAssignmentService, identityService)
	assessmentPlacementsHandler := assessmenthttp.NewPlacements(assessmentPlacementService, identityService)
	assessmentSessionsHandler := assessmenthttp.NewSessions(assessmentSessionService, identityService)
	publicAssessmentSessionsHandler := assessmenthttp.NewPublicSessions(assessmentSessionService)
	questionHandler := questionhttp.New(
		questionService,
		identityService,
		questionhttp.Options{Import: questionImportService},
	)
	mediaHandler := mediahttp.New(mediaService, identityService)
	organizationsHandler := organizationshttp.New(organizationsService, identityService, schoolInquiryService)
	schoolContractsHandler := organizationshttp.NewSchoolContractHandler(schoolContractService, identityService)
	classroomHandler := realtimehttp.New(realtimeService, identityService, realtimeBroker, cfg.WebOrigin, redisClient)
	parentRepository := parentrepo.NewWithApprovalGateways(db, organizationsRepository, commerceRepository)
	parentService := parentapp.NewService(organizationsService, identityRepository, assessmentRepository, learningRepository).
		WithExtras(parentRepository, parentRepository, parentWeeklySender{comm: communicationService}).
		WithWeeklyReportOperationStore(parentRepository)
	parentsHandler := parentshttp.New(parentService, identityService)
	legacySchoolAccessHandler := organizationshttp.NewLegacy(organizationsService, identityService)

	adminService := application.NewAdminService(identityRepository, adminDirectory)
	accountService := application.NewAccountService(identityRepository)

	googleClient := googleprovider.New(googleprovider.Config{
		ClientID:     cfg.GoogleClientID,
		ClientSecret: cfg.GoogleClientSecret,
		RedirectURI:  cfg.GoogleRedirectURI,
	})
	identityHandler := identityhttp.New(identityService, cfg.IsProduction(), identityhttp.Options{
		Google:         googleClient,
		Admin:          adminService,
		Account:        accountService,
		WebOrigin:      cfg.WebOrigin,
		CookieSecure:   &cfg.CookieSecure,
		RateLimitRedis: redisClient,
		DevAuthEnabled: cfg.DevAuthEnabled,
	})
	if cfg.DevAuthEnabled {
		logger.Warn("dev_auth_enabled_development_only")
	}

	server := httpserver.New(cfg.HTTPAddr, httpserver.Dependencies{
		Logger:                   logger,
		Metrics:                  observability.DefaultHTTPMetrics,
		AllowedOrigins:           cfg.WebOrigin,
		ProxyPolicy:              cfg.ProxyPolicy,
		CSRFVerifier:             sessionCSRFVerifier{svc: identityService},
		DB:                       db,
		Redis:                    redisClient,
		Identity:                 identityHandler,
		Organizations:            organizationsHandler,
		SchoolContracts:          schoolContractsHandler,
		Classroom:                classroomHandler,
		Parents:                  parentsHandler,
		Taxonomy:                 taxonomyHandler,
		NavigationPreferences:    learningnavigation.NewHandler(learningnavigation.NewService(learningnavigation.NewPostgres(db)), identityService),
		LearningEvidence:         learningEvidenceHandler,
		QuestionBank:             questionHandler,
		Assessments:              assessmentHandler,
		Quizzes:                  quizzesHandler,
		AssessmentAttempts:       assessmentAttemptsHandler,
		AssessmentAssignments:    assessmentAssignmentsHandler,
		AssessmentPlacements:     assessmentPlacementsHandler,
		AssessmentSessions:       assessmentSessionsHandler,
		PublicAssessmentSessions: publicAssessmentSessionsHandler,
		Media:                    mediaHandler,
		DevMedia:                 devMediaHandler,
		Courses:                  coursesHandler,
		Lessons:                  lessonsHandler,
		Foundation:               foundationHandler,
		Library:                  libraryHandler,
		ContentManagement:        contentManagementHandler,
		LearningSpaces:           learningSpacesHandler,
		LearningReview:           learningReviewHandler,
		Mastery:                  masteryHandler,
		LearningProgress:         lessonProgressHandler,
		SessionBookings:          sessionBookingsHandler,
		StudyPlans:               studyPlansHandler,
		Interventions:            interventionsHandler,
		Notifications:            communicationHandler,
		Reports:                  reportingHandler,
		Operations:               operationsHandler,
		AI:                       aiHandler,
		Commerce:                 commerceHandler,
		Rewards:                  rewardsHandler,
		LegacySchoolAccess:       legacySchoolAccessHandler,
		Search:                   discoveryHandler,
		PublicArticles:           publicArticlesHandler,
		PublicMockExams:          publicMockCatalogHandler,
	})

	return server, rewardsService
}

type parentWeeklySender struct {
	comm *communicationapp.Service
}

func (p parentWeeklySender) SendParentWeeklySummary(
	ctx context.Context,
	parentUserID string,
	idempotencyKey string,
	title string,
	body string,
) (string, int, int, error) {
	res, err := p.comm.SendSystemCampaign(ctx, idempotencyKey, communication.CampaignWrite{
		Title:    title,
		Body:     body,
		Channels: []communication.Channel{communication.ChannelInApp},
		UserIDs:  []string{parentUserID},
	})
	if err != nil {
		return "", 0, 0, err
	}
	return res.CampaignID, res.Recipients, res.Created, nil
}

// authorNotifier delivers a review-rejection notification to the entity
// author only, through the existing in-app notification system. The
// idempotency key binds the entity and the state the rejection produced,
// so a repeated delivery reuses the first notification.
type authorNotifier struct {
	comm *communicationapp.Service
}

func (n authorNotifier) NotifyAuthor(
	ctx context.Context,
	authorUserID, idempotencyKey, title, body string,
) (bool, error) {
	res, err := n.comm.SendSystemCampaign(ctx, idempotencyKey, communication.CampaignWrite{
		Title:    title,
		Body:     body,
		Channels: []communication.Channel{communication.ChannelInApp},
		UserIDs:  []string{authorUserID},
	})
	if err != nil {
		return false, err
	}
	return res.Recipients > 0, nil
}

func (n authorNotifier) NotifyAssessmentAuthor(
	ctx context.Context,
	authorUserID, idempotencyKey, title, body string,
) (bool, error) {
	return n.NotifyAuthor(ctx, authorUserID, idempotencyKey, title, body)
}

type rewardsProducerAdapter struct {
	svc *rewardsapp.Service
}

func (a rewardsProducerAdapter) OnLessonQualified(ctx context.Context, userID, lessonID, contextType, courseID, topicID string) error {
	return a.svc.EnqueueAndDispatchEducationalEvent(ctx, rewards.EducationalEventInput{
		UserID:    userID,
		EventType: "LessonQualified",
		EventID:   "lesson:" + userID + ":" + lessonID,
		Metadata: map[string]any{
			"lessonId":    lessonID,
			"contextType": contextType,
			"courseId":    courseID,
			"topicId":     topicID,
		},
	})
}

func (a rewardsProducerAdapter) OnSkillMastered(ctx context.Context, studentID, skillID, prevStatus, newStatus, attemptID string) error {
	return a.svc.EnqueueAndDispatchEducationalEvent(ctx, rewards.EducationalEventInput{
		UserID:         studentID,
		EventType:      "SkillMasteryChanged",
		EventID:        "skill:" + studentID + ":" + skillID,
		PreviousStatus: prevStatus,
		NewStatus:      newStatus,
		Metadata: map[string]any{
			"skillId":   skillID,
			"attemptId": attemptID,
		},
	})
}

func (a rewardsProducerAdapter) OnAttemptFinalized(ctx context.Context, studentID, attemptID string, accuracyPct int) error {
	return a.svc.EnqueueAndDispatchEducationalEvent(ctx, rewards.EducationalEventInput{
		UserID:      studentID,
		EventType:   "AttemptFinalized",
		EventID:     "attempt:" + attemptID,
		AccuracyPct: &accuracyPct,
		Metadata: map[string]any{
			"attemptId":   attemptID,
			"accuracyPct": accuracyPct,
		},
	})
}

// sessionCSRFVerifier adapts the identity service to the global CSRF
// backstop. An unknown, expired, or disabled session is not enforced: there
// is no ambient authority, and the handler owns the 401/public decision. A
// live session with a mismatched token is blocked; infrastructure errors
// fail closed in the middleware.
type sessionCSRFVerifier struct {
	svc *application.Service
}

func (v sessionCSRFVerifier) VerifySessionCSRF(ctx context.Context, sessionToken, csrfToken string) (bool, error) {
	auth, err := v.svc.Authenticate(ctx, sessionToken)
	if errors.Is(err, application.ErrUnauthenticated) || errors.Is(err, application.ErrAccountDisabled) {
		return false, nil
	}
	if err != nil {
		return true, err
	}
	if err := v.svc.VerifyCSRF(auth, csrfToken); err != nil {
		return true, httpguard.ErrCSRFBlocked
	}
	return true, nil
}
