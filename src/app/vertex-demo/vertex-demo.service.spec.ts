import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { VertexDemoService } from './vertex-demo.service';

describe('VertexDemoService', () => {
  let service: VertexDemoService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [VertexDemoService]
    });
    service = TestBed.inject(VertexDemoService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should call POST /api/chat/compare with prompt and userId', () => {
    service.comparePrompt('What is our remote work policy?', 'tester').subscribe((res) => {
      expect(res.traceId).toBe('abc123');
    });

    const req = httpMock.expectOne('http://localhost:3001/api/chat/compare');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      prompt: 'What is our remote work policy?',
      userId: 'tester'
    });
    req.flush({ traceId: 'abc123' });
  });

  it('should call POST /api/eval/run when running golden evals', () => {
    service.runEvalSuite('simulation').subscribe((report) => {
      expect(report.productionPassRatePct).toBe(100);
    });

    const req = httpMock.expectOne('http://localhost:3001/api/eval/run');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ mode: 'simulation' });
    req.flush({ productionPassRatePct: 100 });
  });
});
