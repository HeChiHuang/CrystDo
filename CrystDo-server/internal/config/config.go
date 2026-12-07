package config

import (
	"fmt"
	"os"
	"time"
)

// Config 是服务的全部外部配置，来自环境变量。
type Config struct {
	Addr     string // 监听地址，默认 127.0.0.1:8787
	LogLevel string // debug / info / warn / error
	DBDSN    string // MySQL DSN，serve / createuser / passwd 都必填

	JWTSecret         string
	MasterKey         string
	JWTSecretPrevious string
	AccessTTL         time.Duration
	RefreshTTL        time.Duration
	LLMTimeout        time.Duration
	CodeTopBase       string // 题源根地址；自建镜像或测试时可覆盖
}

// Load 读取环境变量。缺省值只覆盖开发环境需要的部分。
func Load() (Config, error) {
	accessTTL, err := time.ParseDuration(env("CRYSTDO_ACCESS_TTL", "15m"))
	if err != nil {
		return Config{}, fmt.Errorf("CRYSTDO_ACCESS_TTL 不是合法的时长（例如 15m）: %w", err)
	}
	refreshTTL, err := time.ParseDuration(env("CRYSTDO_REFRESH_TTL", "720h"))
	if err != nil {
		return Config{}, fmt.Errorf("CRYSTDO_REFRESH_TTL 不是合法的时长（例如 720h）: %w", err)
	}
	llmTimeout, err := time.ParseDuration(env("CRYSTDO_LLM_TIMEOUT", "120s"))
	if err != nil {
		return Config{}, fmt.Errorf("CRYSTDO_LLM_TIMEOUT 不是合法的时长（例如 120s）: %w", err)
	}

	return Config{
		Addr:              env("CRYSTDO_ADDR", "127.0.0.1:8787"),
		LogLevel:          env("CRYSTDO_LOG_LEVEL", "info"),
		DBDSN:             os.Getenv("CRYSTDO_DB_DSN"),
		JWTSecret:         os.Getenv("CRYSTDO_JWT_SECRET"),
		MasterKey:         os.Getenv("CRYSTDO_MASTER_KEY"),
		JWTSecretPrevious: os.Getenv("CRYSTDO_JWT_SECRET_PREVIOUS"),
		AccessTTL:         accessTTL,
		RefreshTTL:        refreshTTL,
		LLMTimeout:        llmTimeout,
		CodeTopBase:       env("CRYSTDO_CODETOP_BASE", "https://codetop.cc"),
	}, nil
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
