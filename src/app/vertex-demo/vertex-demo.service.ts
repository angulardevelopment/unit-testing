import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  CompareResponse,
  DemoConfig,
  EvalReport,
  HealthResponse,
  TelemetryResponse
} from './vertex-demo.models';

@Injectable({
  providedIn: 'root'
})
export class VertexDemoService {
  readonly apiBase = 'http://localhost:3001/api';

  constructor(private http: HttpClient) {}

  getHealth(): Observable<HealthResponse> {
    return this.http.get<HealthResponse>(`${this.apiBase}/health`);
  }

  comparePrompt(prompt: string, userId = 'demo-user'): Observable<CompareResponse> {
    return this.http.post<CompareResponse>(`${this.apiBase}/chat/compare`, { prompt, userId });
  }

  runEvalSuite(mode?: string): Observable<EvalReport> {
    return this.http.post<EvalReport>(`${this.apiBase}/eval/run`, { mode });
  }

  getTelemetry(): Observable<TelemetryResponse> {
    return this.http.get<TelemetryResponse>(`${this.apiBase}/telemetry`);
  }

  updateConfig(partial: Partial<DemoConfig>): Observable<{ config: DemoConfig }> {
    return this.http.post<{ config: DemoConfig }>(`${this.apiBase}/config`, partial);
  }

  resetDemo(): Observable<{ ok: boolean; config: DemoConfig }> {
    return this.http.post<{ ok: boolean; config: DemoConfig }>(`${this.apiBase}/reset`, {});
  }
}
