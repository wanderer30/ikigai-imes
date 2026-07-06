-- DropForeignKey
ALTER TABLE `ProcessInstance` DROP FOREIGN KEY `ProcessInstance_caseId_fkey`;

-- DropForeignKey
ALTER TABLE `ProcessInstance` DROP FOREIGN KEY `ProcessInstance_processId_fkey`;

-- DropForeignKey
ALTER TABLE `ProcessInstance` DROP FOREIGN KEY `ProcessInstance_submissionId_fkey`;

-- DropForeignKey
ALTER TABLE `ProcessEdge` DROP FOREIGN KEY `ProcessEdge_sourceId_fkey`;

-- DropForeignKey
ALTER TABLE `ProcessEdge` DROP FOREIGN KEY `ProcessEdge_targetId_fkey`;

-- DropForeignKey
ALTER TABLE `Case` DROP FOREIGN KEY `Case_workflowId_fkey`;

-- DropForeignKey
ALTER TABLE `Case` DROP FOREIGN KEY `Case_startedBy_fkey`;

-- DropForeignKey
ALTER TABLE `Process` DROP FOREIGN KEY `Process_workflowId_fkey`;

-- DropForeignKey
ALTER TABLE `Process` DROP FOREIGN KEY `Process_formId_fkey`;

-- DropForeignKey
ALTER TABLE `Workflow` DROP FOREIGN KEY `Workflow_createdBy_fkey`;

-- DropTable
DROP TABLE `ProcessInstance`;

-- DropTable
DROP TABLE `ProcessEdge`;

-- DropTable
DROP TABLE `Case`;

-- DropTable
DROP TABLE `Process`;

-- DropTable
DROP TABLE `Workflow`;
