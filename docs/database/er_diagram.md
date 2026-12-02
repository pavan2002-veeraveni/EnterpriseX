# EnterpriseX – Entity Relationship Diagram

```mermaid
erDiagram
    Organization ||--o{ Branch : has
    Organization ||--o{ Warehouse : owns
    Organization ||--o{ User : employs
    Organization ||--o{ Role : defines
    Branch ||--o{ Department : contains
    Branch ||--o{ Warehouse : operates

    User ||--o{ UserRole : assigned
    Role ||--o{ UserRole : granted
    Role ||--o{ RolePermission : includes
    Permission ||--o{ RolePermission : mapped
    User ||--o{ UserApprovalLimit : constrained_by
    User ||--o{ RefreshToken : holds
    User ||--o{ LoginAudit : logs

    Vendor ||--o{ VendorContact : has
    Vendor ||--o{ VendorAddress : has
    Vendor ||--o{ PurchaseOrder : fulfills
    PurchaseRequisition ||--o{ PurchaseRequisitionItem : contains
    PurchaseRequisition ||--o{ PurchaseOrder : converts_to
    PurchaseOrder ||--o{ PurchaseOrderItem : contains
    PurchaseOrder ||--o{ GoodsReceipt : receives
    GoodsReceipt ||--o{ GoodsReceiptItem : details

    ProductCategory ||--o{ Product : classifies
    Product ||--o{ StockBalance : stocked_at
    Warehouse ||--o{ StockBalance : stores
    Product ||--o{ StockMovement : tracks
    Warehouse ||--o{ StockMovement : records
    Product ||--o{ StockReservation : reserves
    Warehouse ||--o{ StockTransfer : transfers

    Customer ||--o{ SalesOrder : places
    SalesOrder ||--o{ SalesOrderItem : contains

    Invoice ||--o{ InvoiceItem : contains
    Payment ||--o{ PaymentAllocation : allocates
    Invoice ||--o{ PaymentAllocation : settles

    ChartOfAccount ||--o{ JournalEntryLine : posts_to
    FinancialPeriod ||--o{ JournalEntry : scopes
    JournalEntry ||--o{ JournalEntryLine : comprises

    ApprovalWorkflow ||--o{ ApprovalWorkflowStep : defines
    ApprovalWorkflow ||--o{ ApprovalRequest : initiates
    ApprovalRequest ||--o{ ApprovalAction : records
```
