'use client'

export const withBasePath = (f: string) => (process.env.NEXT_PUBLIC_BASE_PATH || '') + f
