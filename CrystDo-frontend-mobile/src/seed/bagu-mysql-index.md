# MySQL 索引：一条 SQL 到底走了哪个索引

这篇是给「能背 B+ 树但不会看执行计划」的自己写的。

## 索引失效的六个典型场景

1. **左模糊**：`like '%abc'`
2. **函数/运算**：`where date(create_time) = '2026-01-01'`、`where id + 1 = 10`
3. **隐式类型转换**：`varchar` 字段传数字，`where phone = 13800000000`
4. **联合索引不满足最左前缀**
5. **OR 两侧有一侧没索引**
6. **优化器认为全表扫更便宜**（区分度太低，比如性别字段）

## 联合索引与最左前缀

索引 `(a, b, c)` 相当于建了 `(a)`、`(a,b)`、`(a,b,c)` 三个索引。

```sql
-- 走索引
where a = 1 and b = 2
where a = 1 and c = 3          -- a 能用，c 用不上
-- 不走索引
where b = 2 and c = 3
```

**范围查询会截断后续列**：`where a > 1 and b = 2` 里 `b` 用不上索引。

## explain 我只看四列

| 列 | 关注什么 |
| --- | --- |
| `type` | `const` > `eq_ref` > `ref` > `range` > `index` > `ALL` |
| `key` | 实际用的索引，`NULL` 就是没走 |
| `rows` | 预估扫描行数，和结果集差太多要警惕 |
| `Extra` | `Using filesort`、`Using temporary` 是优化信号 |

## 覆盖索引

如果查询的列全在索引里，就不用回表。`select id, name from user where name = ?` 配 `(name, id)` 或 `(name)`（二级索引天然带主键）就是覆盖索引，`Extra` 会显示 `Using index`。

## 一个反直觉的点

`order by` 想用上索引，排序字段的顺序必须和索引一致，且不能是 `desc` 混合——MySQL 8.0 之后支持降序索引，但建索引时得显式写 `desc`。

> 复盘：之前线上一个慢查询，`explain` 显示 `type=ALL`，原因是字段是 `varchar` 但代码传了 `long`，隐式转换把索引废了。改成字符串传参后回到 `ref`。
