package main

import (
	"context"
	"database/sql"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"crystdo/server/internal/auth"
	"crystdo/server/internal/codetop"
	"crystdo/server/internal/config"
	"crystdo/server/internal/httpapi"
	"crystdo/server/internal/interview"
	"crystdo/server/internal/library"
	"crystdo/server/internal/llm"
	"crystdo/server/internal/mastery"
	"crystdo/server/internal/metrics"
	"crystdo/server/internal/plan"
	"crystdo/server/internal/recall"
	"crystdo/server/internal/resume"
	"crystdo/server/internal/store"
)

// 构建时可用 -ldflags "-X main.version=xxx" 覆盖
var version = "0.1.0-dev"

func main() {
	cmd := "serve"
	args := os.Args[1:]
	if len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		cmd = args[0]
		args = args[1:]
	}

	var err error
	switch cmd {
	case "serve":
		err = runServe(args)
	case "createuser":
		err = runCreateUser(args)
	case "passwd":
		err = runPasswd(args)
	case "version":
		fmt.Printf("crystdo-api %s\n", version)
		return
	case "help", "-h", "--help":
		usage()
		return
	default:
		fmt.Fprintf(os.Stderr, "未知子命令: %s\n\n", cmd)
		usage()
		os.Exit(2)
	}

	if err != nil {
		fmt.Fprintf(os.Stderr, "错误: %v\n", err)
		os.Exit(1)
	}
}

func usage() {
	fmt.Fprintf(os.Stderr, `用法: crystdo-api <命令> [参数]

命令:
  serve        启动 HTTP 服务（默认）
  createuser   创建账号
  passwd       重置账号密码
  version      打印版本号

示例:
  crystdo-api serve
  crystdo-api createuser --handle huangfu --password-stdin
  crystdo-api passwd --handle huangfu --password-stdin
`)
}

/* ---------------- serve ---------------- */

func runServe(args []string) error {
	fs := flag.NewFlagSet("serve", flag.ContinueOnError)
	if err := fs.Parse(args); err != nil {
		return err
	}

	cfg, err := config.Load()
	if err != nil {
		return err
	}
	if cfg.DBDSN == "" {
		return errors.New("缺少 CRYSTDO_DB_DSN")
	}

	logger := newLogger(cfg.LogLevel)
	slog.SetDefault(logger)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	db, err := store.Open(ctx, cfg.DBDSN)
	if err != nil {
		return fmt.Errorf("连接数据库失败: %w", err)
	}
	defer db.Close()

	signer, err := auth.NewSigner([]byte(cfg.JWTSecret), []byte(cfg.JWTSecretPrevious), "crystdo", "crystdo-api", cfg.AccessTTL)
	if err != nil {
		return err
	}

	limiter := auth.NewLimiter(5, 15*time.Minute)
	svc := auth.NewService(
		store.NewUserRepo(db),
		store.NewSessionRepo(db),
		signer,
		limiter,
		cfg.AccessTTL,
		cfg.RefreshTTL,
	)

	go func() {
		t := time.NewTicker(10 * time.Minute)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				limiter.GC()
			}
		}
	}()

	var llmService *llm.Service
	if cfg.MasterKey != "" {
		masterKey, err := llm.ParseMasterKey(cfg.MasterKey)
		if err != nil {
			return err
		}
		cipher, err := llm.NewCipher(masterKey)
		if err != nil {
			return err
		}
		llmService = llm.NewService(store.NewLLMRepo(db), cipher, llm.NewClient(cfg.LLMTimeout))
	}

	libraryService := library.NewService(store.NewLibraryRepo(db))
	planService := plan.NewService(store.NewPlanRepo(db))
	resumeService := resume.NewService(store.NewResumeRepo(db))
	recallService := recall.NewService(store.NewRecallRepo(db), llmService)
	masteryService := mastery.NewService(store.NewMasteryRepo(db))
	codeTopClient := codetop.NewClient(cfg.CodeTopBase)

	var interviewService *interview.Service
	if llmService != nil {
		interviewService = interview.NewService(store.NewInterviewRepo(db), llmService)
	}

	registry := metrics.NewRegistry()
	registry.Gauge("crystdo_db_open_connections", "数据库打开的连接数", func() float64 {
		return float64(db.Stats().OpenConnections)
	})
	registry.Gauge("crystdo_db_in_use_connections", "数据库使用中的连接数", func() float64 {
		return float64(db.Stats().InUse)
	})
	registry.Gauge("crystdo_db_wait_count", "等待数据库连接的累计次数", func() float64 {
		return float64(db.Stats().WaitCount)
	})
	registry.Gauge("crystdo_db_wait_seconds_total", "等待数据库连接的累计秒数", func() float64 {
		return db.Stats().WaitDuration.Seconds()
	})

	if err := recallService.Seed(context.Background()); err != nil {
		logger.Warn("recall seed failed", "err", err)
	}

	srv := &http.Server{
		Addr: cfg.Addr,
		Handler: httpapi.NewRouter(httpapi.Deps{
			Logger:    logger,
			Version:   version,
			Auth:      svc,
			LLM:       llmService,
			Library:   libraryService,
			Interview: interviewService,
			Plan:      planService,
			Resume:    resumeService,
			Recall:    recallService,
			CodeTop:   codeTopClient,
			Mastery:   masteryService,
			Metrics:   registry,
		}),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		// SSE 需要长连接：不设 WriteTimeout，由 handler 自己的 context 控制
		WriteTimeout: 0,
		IdleTimeout:  120 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("http server listening", "addr", cfg.Addr, "version", version)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	select {
	case err := <-errCh:
		logger.Error("server failed", "err", err)
		return err
	case <-ctx.Done():
		logger.Info("manual shutdown")
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return fmt.Errorf("优雅退出失败: %w", err)
	}
	logger.Info("stopped")
	return nil
}

/* ---------------- createuser / passwd ---------------- */

func runCreateUser(args []string) error {
	fs := flag.NewFlagSet("createuser", flag.ContinueOnError)
	handle := fs.String("handle", "", "登录名")
	displayName := fs.String("display-name", "", "显示名，默认与 handle 相同")
	_ = fs.Bool("password-stdin", true, "从标准输入读取密码（唯一支持的输入方式）")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *handle == "" {
		return errors.New("--handle 必填")
	}
	if *displayName == "" {
		*displayName = *handle
	}

	password, err := readPassword()
	if err != nil {
		return err
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return err
	}

	ctx := context.Background()
	db, err := openDB(ctx)
	if err != nil {
		return err
	}
	defer db.Close()

	u := &auth.User{
		ID:           auth.NewID("u_"),
		Handle:       *handle,
		DisplayName:  *displayName,
		PasswordHash: hash,
	}
	if err := store.NewUserRepo(db).Create(ctx, u); err != nil {
		return fmt.Errorf("创建账号失败（handle 可能已存在）: %w", err)
	}

	fmt.Printf("已创建账号 %s (id=%s)\n", u.Handle, u.ID)
	return nil
}

func runPasswd(args []string) error {
	fs := flag.NewFlagSet("passwd", flag.ContinueOnError)
	handle := fs.String("handle", "", "登录名")
	_ = fs.Bool("password-stdin", true, "从标准输入读取密码（唯一支持的输入方式）")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *handle == "" {
		return errors.New("--handle 必填")
	}

	password, err := readPassword()
	if err != nil {
		return err
	}
	hash, err := auth.HashPassword(password)
	if err != nil {
		return err
	}

	ctx := context.Background()
	db, err := openDB(ctx)
	if err != nil {
		return err
	}
	defer db.Close()

	repo := store.NewUserRepo(db)
	u, err := repo.ByHandle(ctx, *handle)
	if err != nil {
		if errors.Is(err, auth.ErrNotFound) {
			return fmt.Errorf("账号不存在: %s", *handle)
		}
		return err
	}
	if err := repo.UpdatePassword(ctx, u.ID, hash, time.Now().UTC()); err != nil {
		return err
	}
	fmt.Printf("已重置 %s 的密码\n", u.Handle)
	return nil
}

func openDB(ctx context.Context) (*sql.DB, error) {
	cfg, err := config.Load()
	if err != nil {
		return nil, err
	}
	if cfg.DBDSN == "" {
		return nil, errors.New("缺少 CRYSTDO_DB_DSN")
	}
	return store.Open(ctx, cfg.DBDSN)
}

func readPassword() (string, error) {
	fmt.Fprint(os.Stderr, "输入密码（回车结束）: ")
	raw, err := io.ReadAll(io.LimitReader(os.Stdin, 1024))
	if err != nil {
		return "", err
	}
	password := strings.TrimRight(string(raw), "\r\n")
	if err := auth.ValidatePassword(password); err != nil {
		return "", err
	}
	return password, nil
}

func newLogger(level string) *slog.Logger {
	var lvl slog.Level
	if err := lvl.UnmarshalText([]byte(level)); err != nil {
		lvl = slog.LevelInfo
	}
	return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: lvl}))
}
