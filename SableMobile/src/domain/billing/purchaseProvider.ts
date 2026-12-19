export type PurchaseStatus={active:boolean;expiresAt?:string};
export interface PurchaseProvider{getStatus():Promise<PurchaseStatus>;restore():Promise<PurchaseStatus>}
export const mockPurchaseProvider:PurchaseProvider={async getStatus(){return{active:false}},async restore(){return{active:false}}};
