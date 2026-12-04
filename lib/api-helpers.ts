import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError } from "./db";

export function apiError(status: number, code: string, message: string) {
  return NextResponse.json({ error: code, message }, { status });
}

export function handleApiError(err: unknown) {
  if (err instanceof DatabaseNotConfiguredError) {
    return NextResponse.json(
      {
        error: "DATABASE_NOT_CONFIGURED",
        message: "対戦モードは現在準備中です（データベース未設定）",
      },
      { status: 503 },
    );
  }

  console.error("[API Error]", err instanceof Error ? err.message : "Unknown error");
  return NextResponse.json(
    {
      error: "INTERNAL_ERROR",
      message: "サーバー処理中にエラーが発生しました",
    },
    { status: 500 },
  );
}
