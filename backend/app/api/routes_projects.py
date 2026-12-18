"""
FastAPI Project Management & .polygen Persistence Routes (GEM-09).
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, File, HTTPException, Response, UploadFile, status
from pydantic import BaseModel, Field

from project_engine import (
    ProjectFormatError,
    UnsafeArchiveError,
    UnsupportedProjectVersionError,
    project_store,
)

router = APIRouter(prefix="/projects", tags=["projects"])


class ProjectCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    scene_glb_base64: Optional[str] = None
    prompt: Optional[str] = None
    hierarchy: Optional[Dict[str, Any]] = None
    units: str = "m"
    settings: Dict[str, Any] = Field(default_factory=dict)
    modeling_history: List[Dict[str, Any]] = Field(default_factory=list)
    parametric_components: Dict[str, Any] = Field(default_factory=dict)
    evaluation_settings: Dict[str, Any] = Field(
        default_factory=lambda: {"debounceMs": 180, "maxSubdivTris": 60000}
    )
    sketches: Dict[str, Any] = Field(default_factory=dict)
    feature_history: List[Dict[str, Any]] = Field(default_factory=list)
    materials: Dict[str, Any] = Field(default_factory=dict)
    material_assignments: Dict[str, Any] = Field(default_factory=dict)
    render_settings: Dict[str, Any] = Field(default_factory=dict)
    thumbnail_base64: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class ProjectSaveRequest(BaseModel):
    name: Optional[str] = None
    scene_glb_base64: Optional[str] = None
    hierarchy: Optional[Dict[str, Any]] = None
    units: Optional[str] = None
    settings: Optional[Dict[str, Any]] = None
    modeling_history: Optional[List[Dict[str, Any]]] = None
    parametric_components: Optional[Dict[str, Any]] = None
    evaluation_settings: Optional[Dict[str, Any]] = None
    sketches: Optional[Dict[str, Any]] = None
    feature_history: Optional[List[Dict[str, Any]]] = None
    materials: Optional[Dict[str, Any]] = None
    material_assignments: Optional[Dict[str, Any]] = None
    render_settings: Optional[Dict[str, Any]] = None
    thumbnail_base64: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None


class ProjectDuplicateRequest(BaseModel):
    name: Optional[str] = None


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_project(req: ProjectCreateRequest):
    try:
        return project_store.create_project(
            name=req.name,
            scene_glb_base64=req.scene_glb_base64,
            prompt=req.prompt,
            hierarchy=req.hierarchy,
            units=req.units,
            settings_dict=req.settings,
            modeling_history=req.modeling_history,
            parametric_components=req.parametric_components,
            evaluation_settings=req.evaluation_settings,
            sketches=req.sketches,
            feature_history=req.feature_history,
            materials=req.materials,
            material_assignments=req.material_assignments,
            render_settings=req.render_settings,
            thumbnail_base64=req.thumbnail_base64,
            metadata=req.metadata,
        )
    except ProjectFormatError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.get("")
async def list_projects():
    return project_store.list_projects()


@router.get("/{project_id}")
async def get_project(project_id: str):
    try:
        return project_store.get_project(project_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ProjectFormatError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.put("/{project_id}")
async def update_project(project_id: str, req: ProjectSaveRequest):
    try:
        return project_store.save_project(
            project_id=project_id,
            name=req.name,
            scene_glb_base64=req.scene_glb_base64,
            hierarchy=req.hierarchy,
            units=req.units,
            settings_dict=req.settings,
            modeling_history=req.modeling_history,
            parametric_components=req.parametric_components,
            evaluation_settings=req.evaluation_settings,
            sketches=req.sketches,
            feature_history=req.feature_history,
            materials=req.materials,
            material_assignments=req.material_assignments,
            render_settings=req.render_settings,
            thumbnail_base64=req.thumbnail_base64,
            metadata=req.metadata,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ProjectFormatError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/{project_id}/save")
async def save_project(project_id: str, req: ProjectSaveRequest):
    return await update_project(project_id, req)


@router.post("/{project_id}/duplicate", status_code=status.HTTP_201_CREATED)
async def duplicate_project(project_id: str, req: Optional[ProjectDuplicateRequest] = None):
    try:
        return project_store.duplicate_project(project_id, new_name=req.name if req else None)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ProjectFormatError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.delete("/{project_id}")
async def delete_project(project_id: str):
    try:
        project_store.delete_project(project_id)
        return {"success": True, "deleted_project_id": project_id}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ProjectFormatError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/import", status_code=status.HTTP_201_CREATED)
async def import_project(file: UploadFile = File(...)):
    raw = await file.read()
    try:
        return project_store.import_polygen(raw)
    except (UnsafeArchiveError, UnsupportedProjectVersionError, ProjectFormatError) as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.get("/{project_id}/export")
async def export_project(project_id: str):
    try:
        proj = project_store.get_project(project_id)
        archive = project_store.export_polygen(project_id)
        safe_name = re.sub(r"[^a-zA-Z0-9_-]", "_", proj["name"]).strip("_") or project_id
        return Response(
            content=archive,
            media_type="application/zip",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.polygen"'},
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ProjectFormatError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
