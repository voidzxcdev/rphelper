import { NextResponse } from "next/server";

export function refuseCrossSite(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json(
      { error: "Запрос отклонён: он пришёл не со страницы этого приложения." },
      { status: 403 },
    );
  }
  return null;
}
