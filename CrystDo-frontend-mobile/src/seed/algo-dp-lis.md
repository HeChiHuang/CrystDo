# 最长递增子序列：O(n²) 到 O(n log n)

LIS 是我反复忘、反复捡回来的一道题。这次把两种解法都写清楚，重点是**二分里那个 lower_bound 到底在找什么**。

## 朴素 DP

`dp[i]` = 以 `nums[i]` 结尾的最长递增子序列长度。

```java
int[] dp = new int[n];
Arrays.fill(dp, 1);
for (int i = 0; i < n; i++)
  for (int j = 0; j < i; j++)
    if (nums[j] < nums[i]) dp[i] = Math.max(dp[i], dp[j] + 1);
```

时间复杂度 `O(n²)`，空间 `O(n)`。

## 贪心 + 二分

维护一个数组 `tails`，`tails[k]` 表示**长度为 `k+1` 的递增子序列的最小结尾值**。

关键性质：`tails` 一定是**严格递增**的，所以可以用二分查找插入位置。

```java
List<Integer> tails = new ArrayList<>();
for (int x : nums) {
  int pos = lowerBound(tails, x);   // 第一个 >= x 的位置
  if (pos == tails.size()) tails.add(x);
  else tails.set(pos, x);
}
return tails.size();
```

## 易错点

- **严格递增**要用 `lower_bound`（第一个 `>= x`）；非严格递增要用 `upper_bound`（第一个 `> x`）。混用直接错。
- `tails` 本身**不是**任何一个合法的 LIS，它只保证长度正确。题目如果要还原序列，得额外记录前驱。

```java
static int lowerBound(List<Integer> a, int target) {
  int lo = 0, hi = a.size();
  while (lo < hi) {
    int mid = (lo + hi) >>> 1;
    if (a.get(mid) < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
```

## 复杂度

| 解法 | 时间 | 空间 |
| --- | --- | --- |
| 朴素 DP | O(n²) | O(n) |
| 贪心 + 二分 | O(n log n) | O(n) |
