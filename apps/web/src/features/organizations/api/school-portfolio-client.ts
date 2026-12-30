import {request as organizationsRequest,type SchoolSummary,type SchoolPortfolioStats} from './organizations-client';

export interface PortfolioSchool extends SchoolSummary {stats:SchoolPortfolioStats;contractEffective:boolean;readinessScore:number}
export type PortfolioReadiness='all'|'ready'|'near_ready'|'needs_setup';
export interface SchoolPortfolioPage {schools:PortfolioSchool[];page:number;limit:number;hasMore:boolean}
export interface SchoolPortfolioSummary {totalSchools:number;ready:number;nearReady:number;needsSetup:number;totalStudents:number;totalClasses:number;asOf:string}
export const schoolPortfolioClient={
  schoolPortfolio(search:string,readiness:PortfolioReadiness,page:number,signal?:AbortSignal){
    const query=new URLSearchParams({page:String(page),limit:'25',search:search.trim(),readiness});
    return organizationsRequest<SchoolPortfolioPage>(`/api/v1/schools/admin/portfolio?${query}`,{signal,cache:'no-store'});
  },
  schoolPortfolioSummary(signal?:AbortSignal){
    return organizationsRequest<SchoolPortfolioSummary>('/api/v1/schools/admin/portfolio-summary',{signal,cache:'no-store'});
  },
};
