// Common types used across the application

export interface PaginationQuery {
  page?: number;
  limit?: number;
}

export interface PaginationResult {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    message: string;
    stack?: string;
  };
  message?: string;
}

export interface JwtPayload {
  id: string;
  username: string;
  role: 'user' | 'admin' | 'subadmin';
  iat?: number;
  exp?: number;
}

export type Language = 'hindi' | 'english' | 'punjabi';
export type Theme = 'light' | 'dark';

export interface DeviceInfo {
  ip: string;
  country?: string;
  region?: string;
  city?: string;
  browser?: string;
  browserVersion?: string;
  os?: string;
  osVersion?: string;
  device?: string;
  deviceType?: string;
}
