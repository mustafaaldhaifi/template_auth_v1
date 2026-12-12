import { NextRequest } from "next/server";

export async function POST(request: NextRequest): Promise<Response>{
    
    return Response.json( "order data" );
}