// Єдиний базовий URL backend-сервера FastAPI для всього фронтенду.
//
// Раніше в проєкті були два різні env-змінні з різними дефолтами:
//   NEXT_PUBLIC_API_URL   (дефолт http://localhost:8000 — неіснуючий порт)
//   NEXT_PUBLIC_PYTHON_API (дефолт http://127.0.0.1:8010)
// через що частини сторінок могли битися не в той порт. Пріоритет:
//   1. NEXT_PUBLIC_PYTHON_API
//   2. NEXT_PUBLIC_API_URL
//   3. http://127.0.0.1:8010 (порт backend-за замовчуванням, див. README)
export const API_BASE: string =
  process.env.NEXT_PUBLIC_PYTHON_API ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:8010";
