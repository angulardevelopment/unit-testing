import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { VertexDemoComponent } from './vertex-demo/vertex-demo.component';
import { UnitComponent } from './unit/unit.component';

const routes: Routes = [
  { path: '', redirectTo: 'vertex-demo', pathMatch: 'full' },
  { path: 'vertex-demo', component: VertexDemoComponent },
  { path: 'unit-sandbox', component: UnitComponent }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }
