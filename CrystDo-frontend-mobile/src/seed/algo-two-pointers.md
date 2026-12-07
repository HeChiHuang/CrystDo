# 滑动窗口：三个必须背下来的模板

滑动窗口的本质是**用左右指针维护一个区间，让区间内的信息可以增量更新**。难点从来不是模板，而是「什么时候该收缩左边界」。

## 模板一：最长区间（窗口越大越好）

```java
int left = 0, best = 0;
for (int right = 0; right < n; right++) {
  // 1. 把 right 纳入窗口
  add(nums[right]);
  // 2. 当窗口非法时收缩
  while (!valid()) {
    remove(nums[left]);
    left++;
  }
  // 3. 此时窗口合法，更新答案
  best = Math.max(best, right - left + 1);
}
```

典型题：无重复字符的最长子串、至多包含 K 个不同字符的最长子串。

## 模板二：最短区间（窗口越小越好）

```java
int left = 0, best = Integer.MAX_VALUE;
for (int right = 0; right < n; right++) {
  add(nums[right]);
  while (valid()) {                 // 合法就尽量收缩
    best = Math.min(best, right - left + 1);
    remove(nums[left]);
    left++;
  }
}
```

典型题：最小覆盖子串、长度最小的子数组。

## 模板三：定长窗口

窗口大小固定为 `k`，每次右移一格，进来一个出去一个。典型题：滑动窗口最大值（配合单调队列）。

## 什么时候用不了

窗口收缩时信息**无法撤销**的场景。比如「窗口内最大值」用普通计数没法在移除时更新，这时要换单调队列；再比如「窗口内不同元素个数」可以撤销，但如果要维护中位数就得用对顶堆。

> 判断口诀：`add / remove` 都能 O(1) 做，才用滑窗。

## 边界细节

- 空数组、`k > n`、全相同元素，这三类用例最容易翻车。
- `while` 还是 `if`：只要收缩后仍可能非法，就必须 `while`。
