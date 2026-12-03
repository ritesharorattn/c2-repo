import { Router, type Request, type Response } from "express";
import { sendDocumentHttpResult } from "../helpers/sendHttpResult";
import { authenticateRequest } from "../middleware/authentication";
import * as DocumentHttpService from "../service/documentHttpService";

const documentRouter = Router();
documentRouter.use(authenticateRequest);

function getDocumentId(request: Request): string | undefined {
  const documentId = request.params.docId;
  return typeof documentId === "string" ? documentId : undefined;
}

documentRouter.get("/", async (request, response) => {
  sendDocumentHttpResult(
    response,
    await DocumentHttpService.listDocumentsForUser(request.currentUser),
  );
});

documentRouter.get("/:docId", async (request, response) => {
  sendDocumentHttpResult(
    response,
    await DocumentHttpService.previewDocumentForUser(
      request.currentUser,
      getDocumentId(request),
    ),
  );
});

documentRouter.get("/:docId/preview", async (request, response) => {
  sendDocumentHttpResult(
    response,
    await DocumentHttpService.previewDocumentForUser(
      request.currentUser,
      getDocumentId(request),
    ),
  );
});

documentRouter.get(
  "/:docId/sections/:sectionId",
  async (request, response) => {
    sendDocumentHttpResult(
      response,
      await DocumentHttpService.getDocumentSectionForUser(
        request.currentUser,
        getDocumentId(request),
        request.params.sectionId,
      ),
    );
  },
);

documentRouter.patch("/:docId", async (request, response) => {
  sendDocumentHttpResult(
    response,
    await DocumentHttpService.updateDocumentForUser(
      request.currentUser,
      getDocumentId(request),
      request,
    ),
  );
});

documentRouter.put("/:docId", async (request, response) => {
  sendDocumentHttpResult(
    response,
    await DocumentHttpService.updateDocumentForUser(
      request.currentUser,
      getDocumentId(request),
      request,
    ),
  );
});

documentRouter.delete("/:docId", async (request, response) => {
  sendDocumentHttpResult(
    response,
    await DocumentHttpService.deleteDocumentForUser(
      request.currentUser,
      getDocumentId(request),
    ),
  );
});

documentRouter.post("/", async (request, response) => {
  sendDocumentHttpResult(
    response,
    await DocumentHttpService.uploadDocumentForUser(request.currentUser, request),
  );
});

documentRouter.post("/upload", async (request, response) => {
  sendDocumentHttpResult(
    response,
    await DocumentHttpService.uploadDocumentForUser(request.currentUser, request),
  );
});

export default documentRouter;