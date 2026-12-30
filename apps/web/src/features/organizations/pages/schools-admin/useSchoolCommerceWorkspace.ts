import {useEffect,useMemo,useState} from 'react';
import {commerceClient} from '../../../commerce/api/commerce-client';
import type {CommerceAccessCode,CommerceProduct,SchoolAccessCodesSummary} from '../../../commerce/api/commerce-types';
import {loadAllSchoolPackageProducts} from './schoolCommerceDirectory';
import {validateSchoolAccessCodePage,validateSchoolAccessCodeSummary} from './schoolCommerceValidation';

const EMPTY_CODES:CommerceAccessCode[]=[];
const EMPTY_PRODUCTS:CommerceProduct[]=[];

export function useSchoolCommerceWorkspace({schoolId,workspaceVersion,packageTab,tabVersion}:{schoolId:string;workspaceVersion:number;packageTab:boolean;tabVersion:number}){
 const scope=JSON.stringify([schoolId,workspaceVersion]);
 const tabScope=JSON.stringify([scope,tabVersion]);
 const [summaryRevision,setSummaryRevision]=useState(0);
 const [summaryResult,setSummaryResult]=useState<{key:string;value:SchoolAccessCodesSummary|null;error:string}|null>(null);
 const summaryKey=JSON.stringify([scope,summaryRevision]);
 const currentSummary=summaryResult?.key===summaryKey?summaryResult:null;
 const summary=currentSummary?.value??null;
 useEffect(()=>{
  if(!schoolId)return;
  const ctrl=new AbortController();
  queueMicrotask(()=>{if(ctrl.signal.aborted)return;
   void commerceClient.schoolAccessCodesSummary(schoolId,ctrl.signal).then(value=>{
    if(!ctrl.signal.aborted)setSummaryResult({key:summaryKey,value:validateSchoolAccessCodeSummary(value,schoolId),error:''});
   }).catch(e=>{if(!ctrl.signal.aborted)setSummaryResult({key:summaryKey,value:null,error:e instanceof Error?e.message:'تعذّر تحميل ملخص الأكواد.'})});
  });
  return()=>ctrl.abort();
 },[schoolId,summaryKey]);
 const [productRevision,setProductRevision]=useState(0);
 const [productResult,setProductResult]=useState<{key:string;items:CommerceProduct[];error:string}|null>(null);
 const productKey=JSON.stringify([tabScope,productRevision]);
 const currentProducts=packageTab&&productResult?.key===productKey?productResult:null;
 const packageProducts=currentProducts?.items??EMPTY_PRODUCTS;
 const paidPackageProducts=useMemo(()=>packageProducts.filter(item=>item.status==='active'&&item.accessMode==='paid'),[packageProducts]);
 const [productSelection,setProductSelection]=useState<{scope:string;id:string}|null>(null);
 const selectedProductId=productSelection?.scope===tabScope&&paidPackageProducts.some(item=>item.id===productSelection.id)?productSelection.id:paidPackageProducts[0]?.id||'';
 useEffect(()=>{
  if(!schoolId||!packageTab)return;
  const ctrl=new AbortController();
  queueMicrotask(()=>{if(ctrl.signal.aborted)return;
   void loadAllSchoolPackageProducts(ctrl.signal).then(result=>{
    if(!ctrl.signal.aborted)setProductResult({key:productKey,items:result.items,error:''});
   }).catch(e=>{if(!ctrl.signal.aborted)setProductResult({key:productKey,items:[],error:e instanceof Error?e.message:'تعذّر تحميل الباقات.'})});
  });
  return()=>ctrl.abort();
 },[schoolId,packageTab,productKey]);
 const [pageState,setPageState]=useState<{scope:string;page:number;revision:number}>({scope:tabScope,page:1,revision:0});
 const page=pageState.scope===tabScope?pageState.page:1;
 const revision=pageState.scope===tabScope?pageState.revision:0;
 const codeKey=JSON.stringify([tabScope,page,revision]);
 const [codeResult,setCodeResult]=useState<{key:string;items:CommerceAccessCode[];hasMore:boolean;error:string}|null>(null);
 const currentCodes=packageTab&&codeResult?.key===codeKey?codeResult:null;
 useEffect(()=>{
  if(!schoolId||!packageTab)return;
  const ctrl=new AbortController();
  queueMicrotask(()=>{if(ctrl.signal.aborted)return;
   void commerceClient.accessCodes(page,25,schoolId,ctrl.signal).then(value=>{
    if(ctrl.signal.aborted)return;
    const result=validateSchoolAccessCodePage(value,schoolId,page,25);
    setCodeResult({key:codeKey,items:result.items,hasMore:result.hasMore,error:''});
   }).catch(e=>{if(!ctrl.signal.aborted)setCodeResult({key:codeKey,items:[],hasMore:false,error:e instanceof Error?e.message:'تعذّر تحميل صفحة الأكواد.'})});
  });
  return()=>ctrl.abort();
 },[schoolId,packageTab,page,codeKey]);
 const move=(next:number)=>setPageState(prev=>({scope:tabScope,page:next,revision:prev.revision+1}));
 return {
  codeSummary:summary,codeSummaryLoading:Boolean(schoolId&&!currentSummary),codeSummaryError:currentSummary?.error||'',
  activeAccessCodesCount:summary?.availableCodes??null,
  refreshCodeSummary:()=>setSummaryRevision(i=>i+1),
  packageProducts,paidPackageProducts,selectedProductId,
  setSelectedProductId:(id:string)=>setProductSelection({scope:tabScope,id}),
  packageProductsLoading:Boolean(packageTab&&schoolId&&!currentProducts),packageProductsError:currentProducts?.error||'',
  retryPackageProducts:()=>setProductRevision(i=>i+1),
  accessCodes:currentCodes?.items??EMPTY_CODES,accessCodesPage:page,accessCodesHasMore:currentCodes?.hasMore??false,
  accessCodesLoading:Boolean(packageTab&&schoolId&&!currentCodes),accessCodesError:currentCodes?.error||'',
  previousAccessCodesPage:()=>{if(currentCodes&&page>1)move(page-1)},
  nextAccessCodesPage:()=>{if(currentCodes?.hasMore)move(page+1)},
  retryAccessCodesPage:()=>move(page),
  refreshAccessCodesAfterWrite:()=>{move(1);setSummaryRevision(i=>i+1)},
 };
}
