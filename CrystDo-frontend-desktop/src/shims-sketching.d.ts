// spike 阶段：这些包由 Vite alias 指向 third_party 源码，
// 类型检查先按 any 处理，正式接入时再补真实类型。
declare module 'sketching-core' {
  export type Editor = any
  export const Editor: any
  export const EDITOR_EVENT: any
  export const LOG_LEVEL: any
  export const Range: any
  export const Point: any
}

declare module 'sketching-delta' {
  export type DeltaSetLike = any
  export const DeltaSet: any
  export const Delta: any
  export const Op: any
  export const OP_TYPE: any
}

declare module 'sketching-plugin' {
  export const Text: any
  export const Rect: any
  export const Image: any
}

declare module 'sketching-utils' {
  export const cs: any
  export const Storage: any
  export const TSON: any
  export const ROOT_DELTA: any
}
