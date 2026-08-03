import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getInfo() {
    return {
      service: 'CRMSPĐ_BE',
      version: '0.0.1',
      stage: 'GĐ1-P0',
    };
  }

  getHealth() {
    return {
      status: 'ok',
      service: 'CRMSPĐ_BE',
      timestamp: new Date().toISOString(),
    };
  }
}
