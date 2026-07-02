import { Injectable } from '@nestjs/common';
import { Subject, Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable()
export class EventSseService {
  private readonly eventSubject = new Subject<any>();

  emit(event: any) {
    this.eventSubject.next(event);
  }

  stream(): Observable<any> {
    return this.eventSubject.asObservable().pipe(
      map((data) => ({ data })),
    );
  }
}
