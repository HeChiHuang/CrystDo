const ASK_IMPORT_TARGET = 'crystdo.import.ask'

/** 导入 .md 时是否先询问放哪个目录（默认是） */
export function shouldAskImportTarget(): boolean {
  return localStorage.getItem(ASK_IMPORT_TARGET) !== '0'
}

export function setAskImportTarget(ask: boolean): void {
  localStorage.setItem(ASK_IMPORT_TARGET, ask ? '1' : '0')
}
