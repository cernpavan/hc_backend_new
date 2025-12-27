import { Request, Response, NextFunction } from 'express';
import geoip from 'geoip-lite';
import UAParser from 'ua-parser-js';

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

export interface RequestWithDevice extends Request {
  deviceInfo?: DeviceInfo;
}

export const collectDeviceInfo = (
  req: RequestWithDevice,
  res: Response,
  next: NextFunction
): void => {
  // Get IP address
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown';

  // Get geo location
  const geo = geoip.lookup(ip);

  // Parse user agent
  const userAgent = req.headers['user-agent'] || '';
  const parser = new UAParser(userAgent);
  const browser = parser.getBrowser();
  const os = parser.getOS();
  const device = parser.getDevice();

  req.deviceInfo = {
    ip,
    country: geo?.country,
    region: geo?.region,
    city: geo?.city,
    browser: browser.name,
    browserVersion: browser.version,
    os: os.name,
    osVersion: os.version,
    device: device.model,
    deviceType: device.type || 'desktop',
  };

  next();
};
