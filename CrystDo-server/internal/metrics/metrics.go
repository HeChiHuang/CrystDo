// Package metrics 提供最小可用的 Prometheus 指标：不依赖第三方库，
// 自己维护计数器/直方图，并输出 Prometheus 文本格式（/metrics）。
package metrics

import (
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

var buckets = []float64{0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30}

type counter struct {
	help   string
	labels []string
	values sync.Map // key -> *atomic.Int64
}

func newCounter(name, help string, labels ...string) *counter {
	return &counter{help: help, labels: labels}
}

func (c *counter) Add(amount int64, labelValues ...string) {
	key := strings.Join(labelValues, "\x00")
	v, _ := c.values.LoadOrStore(key, new(atomic.Int64))
	v.(*atomic.Int64).Add(amount)
}

type histogram struct {
	help    string
	labels  []string
	mu      sync.Mutex
	samples map[string]*histoSample
}

type histoSample struct {
	counts []int64
	sum    float64
	count  int64
}

func newHistogram(name, help string, labels ...string) *histogram {
	return &histogram{help: help, labels: labels, samples: map[string]*histoSample{}}
}

func (h *histogram) Observe(seconds float64, labelValues ...string) {
	key := strings.Join(labelValues, "\x00")
	h.mu.Lock()
	s, ok := h.samples[key]
	if !ok {
		s = &histoSample{counts: make([]int64, len(buckets))}
		h.samples[key] = s
	}
	for i, bound := range buckets {
		if seconds <= bound {
			s.counts[i]++
		}
	}
	s.sum += seconds
	s.count++
	h.mu.Unlock()
}

type Registry struct {
	counters   map[string]*counter
	histograms map[string]*histogram
	gauges     map[string]func() float64
	mu         sync.Mutex
}

func NewRegistry() *Registry {
	return &Registry{
		counters:   map[string]*counter{},
		histograms: map[string]*histogram{},
		gauges:     map[string]func() float64{},
	}
}

func (r *Registry) Counter(name, help string, labels ...string) *counter {
	r.mu.Lock()
	defer r.mu.Unlock()
	c := newCounter(name, help, labels...)
	r.counters[name] = c
	return c
}

func (r *Registry) Histogram(name, help string, labels ...string) *histogram {
	r.mu.Lock()
	defer r.mu.Unlock()
	h := newHistogram(name, help, labels...)
	r.histograms[name] = h
	return h
}

func (r *Registry) Gauge(name, help string, fn func() float64) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.gauges[name] = fn
}

// Handler 输出 Prometheus 文本格式。
func (r *Registry) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		var b strings.Builder

		r.mu.Lock()
		counters := make([]string, 0, len(r.counters))
		for name := range r.counters {
			counters = append(counters, name)
		}
		sort.Strings(counters)
		histograms := make([]string, 0, len(r.histograms))
		for name := range r.histograms {
			histograms = append(histograms, name)
		}
		sort.Strings(histograms)
		gauges := make([]string, 0, len(r.gauges))
		for name := range r.gauges {
			gauges = append(gauges, name)
		}
		sort.Strings(gauges)
		r.mu.Unlock()

		for _, name := range counters {
			c := r.counters[name]
			fmt.Fprintf(&b, "# HELP %s %s\n# TYPE %s counter\n", name, c.help, name)
			c.values.Range(func(key, value any) bool {
				b.WriteString(name)
				b.WriteString(renderLabels(c.labels, strings.Split(key.(string), "\x00")))
				fmt.Fprintf(&b, " %d\n", value.(*atomic.Int64).Load())
				return true
			})
		}

		for _, name := range histograms {
			h := r.histograms[name]
			fmt.Fprintf(&b, "# HELP %s %s\n# TYPE %s histogram\n", name, h.help, name)
			h.mu.Lock()
			for key, sample := range h.samples {
				values := strings.Split(key, "\x00")
				for i, bound := range buckets {
					b.WriteString(name)
					b.WriteString("_bucket")
					b.WriteString(renderLabels(append(h.labels, "le"), append(values, strconv.FormatFloat(bound, 'g', -1, 64))))
					fmt.Fprintf(&b, " %d\n", sample.counts[i])
				}
				b.WriteString(name)
				b.WriteString("_bucket")
				b.WriteString(renderLabels(append(h.labels, "le"), append(values, "+Inf")))
				fmt.Fprintf(&b, " %d\n", sample.count)
				b.WriteString(name)
				b.WriteString("_sum")
				b.WriteString(renderLabels(h.labels, values))
				fmt.Fprintf(&b, " %g\n", sample.sum)
				b.WriteString(name)
				b.WriteString("_count")
				b.WriteString(renderLabels(h.labels, values))
				fmt.Fprintf(&b, " %d\n", sample.count)
			}
			h.mu.Unlock()
		}

		for _, name := range gauges {
			fn := r.gauges[name]
			fmt.Fprintf(&b, "# TYPE %s gauge\n%s %g\n", name, name, fn())
		}

		_, _ = w.Write([]byte(b.String()))
	})
}

func renderLabels(names, values []string) string {
	if len(names) == 0 {
		return ""
	}
	parts := make([]string, 0, len(names))
	for i, name := range names {
		value := ""
		if i < len(values) {
			value = values[i]
		}
		parts = append(parts, fmt.Sprintf(`%s="%s"`, name, strings.ReplaceAll(value, `"`, `\"`)))
	}
	return "{" + strings.Join(parts, ",") + "}"
}

// Middleware 记录每个路由的请求数与耗时。
func (r *Registry) Middleware(next http.Handler) http.Handler {
	requests := r.Counter("crystdo_http_requests_total", "HTTP 请求总数", "route", "method", "status")
	duration := r.Histogram("crystdo_http_request_duration_seconds", "HTTP 请求耗时（秒）", "route", "method")
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: 200}
		next.ServeHTTP(rec, req)
		route := req.Pattern
		if route == "" {
			route = "unmatched"
		}
		requests.Add(1, route, req.Method, strconv.Itoa(rec.status))
		duration.Observe(time.Since(start).Seconds(), route, req.Method)
	})
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (r *statusRecorder) WriteHeader(code int) {
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}

func (r *statusRecorder) Flush() {
	if flusher, ok := r.ResponseWriter.(http.Flusher); ok {
		flusher.Flush()
	}
}
