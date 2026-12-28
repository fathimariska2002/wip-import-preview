import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const BACKEND_URL =
  process.env.BACKEND_URL || "http://127.0.0.1:8000";

export async function GET() {
  try {
    const cookieStore = await cookies();
    const session = cookieStore.get("wip_session")?.value;

    if (!session) {
      return NextResponse.json(
        { detail: "Not authenticated." },
        { status: 401 }
      );
    }

    const backendResponse = await fetch(
      `${BACKEND_URL}/api/auth/me`,
      {
        method: "GET",
        headers: {
          Cookie: `wip_session=${session}`,
          Accept: "application/json",
        },
        cache: "no-store",
      }
    );

    const data = await backendResponse.json().catch(() => ({}));

    if (!backendResponse.ok) {
      return NextResponse.json(
        {
          detail:
            data.detail || "Authentication failed.",
        },
        { status: backendResponse.status }
      );
    }

    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    console.error("Authentication verification error:", error);

    return NextResponse.json(
      { detail: "Unable to verify administrator." },
      { status: 500 }
    );
  }
}