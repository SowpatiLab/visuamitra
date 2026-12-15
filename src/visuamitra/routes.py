import os
import shutil
import tempfile
import signal
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse
import pysam
from typing import Optional, Any
import base64
import re
from pathlib import Path
import uuid

from .visuamitra_script import (
    visuamitra_data_extract_stream, 
    extract_methcutoff, 
    get_cached_overview_summary
)

router = APIRouter()

_SESSION_CACHE: dict[str, dict[str, Optional[str]]] = {}
_CLI_PATHS_CACHE = {"vcf": None, "tbi": None}

def resolve_session_paths(session_id: Optional[str]):
    """Safely look up cached VCF and TBI paths for a specific browser session."""
    if session_id and session_id in _SESSION_CACHE:
        entry = _SESSION_CACHE[session_id]
        vcf_p = entry.get("vcf")
        tbi_p = entry.get("tbi")
        if vcf_p and os.path.exists(vcf_p):
            return vcf_p, (tbi_p if tbi_p and os.path.exists(tbi_p) else None)
    return None, None

def encode_cursor(chr, pos):
    raw = f"{chr}:{pos}"
    return base64.urlsafe_b64encode(raw.encode()).decode()

def decode_cursor(cursor):
    try:
        decoded = base64.urlsafe_b64decode(cursor.encode()).decode()
        c, p = decoded.split(":")
        return c, int(p)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid cursor format")
    
def numerical_sort_key(s):
    # numerical sorting (chr1, chr2, ... chr10)
    return [int(text) if text.isdigit() else text.lower() 
            for text in re.split('([0-9]+)', s)]

@router.post("/vcf-overview-summary")
async def vcf_overview_summary(
    vcf: Any = File(None),
    tbi: Any = File(None),
    session_id: Optional[str] = Form(None),
    vcf_path: Optional[str] = Form(None),
    tbi_path: Optional[str] = Form(None),
    chr: str = Form(...),
    start: int = Form(...),
    end: int = Form(...),
    benign_max: Optional[int] = Form(None),
    inter_min: Optional[int] = Form(None),
    inter_max: Optional[int] = Form(None),
    path_min: Optional[int] = Form(None),
):
    working_vcf_path = ""
    is_browser_upload = (vcf and hasattr(vcf, "filename") and vcf.filename)
    cached_vcf, _ = resolve_session_paths(session_id)

    # 1. Resolve from vcf_path, per-user session_id cache, or CLI cache
    if vcf_path and os.path.isabs(vcf_path):
        working_vcf_path = vcf_path
    elif cached_vcf:
        working_vcf_path = cached_vcf
    elif _CLI_PATHS_CACHE.get("vcf") and os.path.exists(_CLI_PATHS_CACHE["vcf"]):
        working_vcf_path = _CLI_PATHS_CACHE["vcf"]

    # 2. Fallback: Save browser upload AND TBI to persistent session cache
    elif is_browser_upload:
        session_tmpdir = os.path.join(tempfile.gettempdir(), "visuamitra_active_session")
        os.makedirs(session_tmpdir, exist_ok=True)

        working_vcf_path = os.path.join(session_tmpdir, vcf.filename)
        with open(working_vcf_path, "wb") as f:
            shutil.copyfileobj(vcf.file, f)

        # ENSURE TBI FILE IS COPIED TO SESSION DIRECTORY
        if tbi and hasattr(tbi, "filename") and tbi.filename:
            working_tbi_path = os.path.join(session_tmpdir, tbi.filename)
            with open(working_tbi_path, "wb") as f:
                shutil.copyfileobj(tbi.file, f)
            _CLI_PATHS_CACHE["tbi"] = os.path.abspath(working_tbi_path)
        else:
            # Fallback: check if .tbi already exists or index it
            expected_tbi = working_vcf_path + ".tbi"
            if not os.path.exists(expected_tbi):
                try:
                    pysam.tabix_index(working_vcf_path, preset="vcf", force=True)
                except Exception as idx_err:
                    print(f"[WARNING] Auto tabix indexing failed: {idx_err}")

        _CLI_PATHS_CACHE["vcf"] = os.path.abspath(working_vcf_path)
    else:
        raise HTTPException(
            status_code=400,
            detail="Active VCF session path not found on disk. Upload metadata or specify valid vcf_path."
        )

    # Check for index existence before running tabix queries
    tbi_check_1 = working_vcf_path + ".tbi"
    tbi_check_2 = working_vcf_path.rsplit(".", 1)[0] + ".tbi"
    if not os.path.exists(tbi_check_1) and not os.path.exists(tbi_check_2):
        try:
            pysam.tabix_index(working_vcf_path, preset="vcf", force=True)
        except Exception:
            raise HTTPException(
                status_code=400, 
                detail=f"Failed to locate or generate Tabix index (.tbi) for '{os.path.basename(working_vcf_path)}'."
            )

    cutoffs_dict = {}
    if benign_max is not None: cutoffs_dict["benign_max"] = benign_max
    if inter_min is not None: cutoffs_dict["inter_min"] = inter_min
    if inter_max is not None: cutoffs_dict["inter_max"] = inter_max
    if path_min is not None: cutoffs_dict["path_min"] = path_min
    
    cutoffs_tuple = tuple(sorted(cutoffs_dict.items())) if cutoffs_dict else None

    try:
        summary_result = get_cached_overview_summary(
            working_vcf_path, chr, start, end, cutoffs_tuple
        )
        if "error" in summary_result:
            raise HTTPException(status_code=404, detail=summary_result["error"])

        return summary_result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Overview extraction failed: {str(e)}")

@router.post("/get-vcf-metadata")
async def get_vcf_metadata(
    vcf: Optional[UploadFile] = File(None),
    tbi: Optional[UploadFile] = File(None),
    vcf_path: Optional[str] = Form(None)     
):
    """Returns the list of samples, contigs, and metadata description."""
    try:
        # CASE 1: Browser Upload Mode (Saves to isolated per-user session directory)
        if vcf and hasattr(vcf, "filename") and vcf.filename:
            session_id = uuid.uuid4().hex[:12]
            session_tmpdir = os.path.join(tempfile.gettempdir(), f"visuamitra_session_{session_id}")
            os.makedirs(session_tmpdir, exist_ok=True)

            actual_vcf = os.path.join(session_tmpdir, vcf.filename)
            with open(actual_vcf, "wb") as f:
                shutil.copyfileobj(vcf.file, f)

            actual_tbi = None
            if tbi and hasattr(tbi, "filename") and tbi.filename:
                actual_tbi = os.path.join(session_tmpdir, tbi.filename)
                with open(actual_tbi, "wb") as f:
                    shutil.copyfileobj(tbi.file, f)

            _SESSION_CACHE[session_id] = {
                "vcf": os.path.abspath(actual_vcf),
                "tbi": os.path.abspath(actual_tbi) if actual_tbi else None
            }

            res = extract_methcutoff(actual_vcf)
            cutoff_info = res[0] if len(res) > 0 else {}
            total_samples = res[1] if len(res) > 1 else []
            ref_genome = res[2] if len(res) > 2 else "hg38"

            try:
                with pysam.TabixFile(actual_vcf) as tbx:
                    present_contigs = sorted(list(tbx.contigs), key=numerical_sort_key)
            except Exception:
                with pysam.VariantFile(actual_vcf) as vcf_hdr:
                    present_contigs = sorted(list(vcf_hdr.header.contigs), key=numerical_sort_key)

            return {
                "session_id": session_id,
                "meth_cutoff": cutoff_info,
                "samples": total_samples,
                "ref_genome": ref_genome,
                "contigs": present_contigs
            }

        # CASE 2: Local File System / CLI Mode
        env_vcf_path = os.environ.get("VISUAMITRA_VCF")
        resolved_input_path = vcf_path if (vcf_path and os.path.isabs(vcf_path)) else env_vcf_path

        if resolved_input_path:
            if not os.path.exists(resolved_input_path):
                raise HTTPException(
                    status_code=400, 
                    detail=f"Local VCF file path not found on disk: {resolved_input_path}"
                )
            absolute_vcf_path = os.path.abspath(resolved_input_path)
            if os.path.exists(absolute_vcf_path):
                p = Path(absolute_vcf_path)
                absolute_tbi_path = p.with_suffix(p.suffix + ".tbi")
                if not absolute_tbi_path.exists():
                    absolute_tbi_path = p.with_suffix(".tbi")

                _CLI_PATHS_CACHE["vcf"] = absolute_vcf_path
                _CLI_PATHS_CACHE["tbi"] = os.path.abspath(absolute_tbi_path) if absolute_tbi_path.exists() else None
                
                actual_path = absolute_vcf_path            
                res = extract_methcutoff(actual_path)
                cutoff_info = res[0] if len(res) > 0 else {}
                total_samples = res[1] if len(res) > 1 else []
                ref_genome = res[2] if len(res) > 2 else "hg38"

                try:
                    with pysam.TabixFile(actual_path) as tbx:
                        present_contigs = sorted(list(tbx.contigs), key=numerical_sort_key)
                except Exception:
                    with pysam.VariantFile(actual_path) as vcf_hdr:
                        present_contigs = sorted(list(vcf_hdr.header.contigs), key=numerical_sort_key)

                return {
                    "meth_cutoff": cutoff_info,
                    "samples": total_samples,
                    "ref_genome": ref_genome,
                    "contigs": present_contigs
                }
        
        raise HTTPException(status_code=400, detail="No VCF source provided")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read VCF metadata: {str(e)}")

# TSV STREAM CURSOR ENDPOINT (FOR DECOMP / METHYLATION TABS)
@router.post("/vcf-to-tsv-cursor")
async def vcf_to_tsv_cursor(
    vcf: Any = File(None),
    tbi: Any = File(None),
    session_id: Optional[str] = Form(None),
    vcf_path: Optional[str] = Form(None),       
    tbi_path: Optional[str] = Form(None),       
    last_cursor: Optional[str] = Form(None),
    page_size: int = Form(100),
    chr: Optional[str] = Form(None),
    start: Optional[int] = Form(None),
    end: Optional[int] = Form(None),
    samples: Optional[str] = Form(None),
    benign_max: Optional[int] = Form(None),
    inter_min: Optional[int] = Form(None),
    inter_max: Optional[int] = Form(None),
    path_min: Optional[int] = Form(None),
):
    sample_indices = [0]
    if samples:
        try:
            sample_indices = [int(i) for i in samples.split(",")]
        except ValueError:
            raise HTTPException(status_code=400, detail="Samples must be comma-separated integers")

    working_vcf_path = ""
    tmpdir = None

    is_browser_upload = (vcf and hasattr(vcf, "filename") and vcf.filename)
    cached_vcf, cached_tbi = resolve_session_paths(session_id)

    if vcf_path and os.path.isabs(vcf_path):
        resolved_vcf = vcf_path
    elif cached_vcf:
        resolved_vcf = cached_vcf
    elif not is_browser_upload:
        resolved_vcf = _CLI_PATHS_CACHE["vcf"]
    else:
        resolved_vcf = None

    if tbi_path and os.path.isabs(tbi_path):
        resolved_tbi = tbi_path
    elif cached_tbi:
        resolved_tbi = cached_tbi
    elif not is_browser_upload:
        resolved_tbi = _CLI_PATHS_CACHE["tbi"]
    else:
        resolved_tbi = None

    if resolved_vcf:
        if not os.path.exists(resolved_vcf):
            raise HTTPException(
                status_code=400, 
                detail=f"Local VCF path not found on disk: {resolved_vcf}"
            )
        
        # verify if index tracker location exists on disk
        if not resolved_tbi or not os.path.exists(resolved_tbi):
            raise HTTPException(
                status_code=400, 
                detail="Local TBI index path missing or not found on disk."
            )
            
        working_vcf_path = os.path.abspath(resolved_vcf)
    # Browser Mode (vcf must be a real UploadFile)
    elif vcf and hasattr(vcf, "filename") and vcf.filename:
        tmpdir = tempfile.mkdtemp(prefix="vcf_")
        working_vcf_path = os.path.join(tmpdir, vcf.filename)
        
        # Guard the TBI logic too
        if tbi and hasattr(tbi, "filename"):
            working_tbi_path = os.path.join(tmpdir, tbi.filename)
            with open(working_vcf_path, "wb") as f:
                shutil.copyfileobj(vcf.file, f)
            with open(working_tbi_path, "wb") as f:
                shutil.copyfileobj(tbi.file, f)
        else:
            # Fallback if only VCF is uploaded but TBI is missing
            with open(working_vcf_path, "wb") as f:
                shutil.copyfileobj(vcf.file, f)
    else:
        # This triggers if both are missing or 'vcf' was just the string "[object Object]"
        raise HTTPException(
            status_code=400, 
            detail="No valid VCF source found. Check if file path is correct."
        )

    try:
        tabix = pysam.TabixFile(working_vcf_path)
    except OSError:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Failed to open index structure for '{os.path.basename(working_vcf_path)}'. "
                f"The file or its matching '.tbi' tracker may be empty, uncompressed, or corrupted."
            )
        )
    contigs = set(tabix.contigs)

    # BASIC VALIDATION
    if chr and chr not in contigs:
        raise HTTPException(
            status_code=400,
            detail=f"Chromosome '{chr}' not found in VCF"
        )

    if start is not None and start < 1:
        raise HTTPException(status_code=400, detail="Start must be >= 1")
    if end is not None and end < 1:
        raise HTTPException(status_code=400, detail="End must be >= 1")
    if start is not None and end is not None and start > end:
        raise HTTPException(status_code=400, detail="Start must be <= End")

    fetch_start = 0 if start is None else start - 1
    fetch_end = end

    # CHECK
    try:
        if chr:
            # MUST run before streaming
            has_any = False
            for _ in tabix.fetch(chr, fetch_start, fetch_end):
                has_any = True
                break
            if not has_any:
                raise HTTPException(
                    status_code=404,
                    detail=f"No data found in range {start}-{end} on chromosome {chr}"
                )

        elif start is not None or end is not None:
            found = False
            for c in contigs:
                try:
                    for _ in tabix.fetch(c, fetch_start, fetch_end):
                        found = True
                        break
                except ValueError:
                    continue
                if found:
                    break

            if not found:
                raise HTTPException(
                    status_code=404,
                    detail=f"No data found in range {start}-{end} across all chromosomes"
                )

    except ValueError:
        # pysam throws this for invalid regions
        raise HTTPException(
            status_code=400,
            detail=f"Invalid genomic region: chr={chr}, start={start}, end={end}"
        )

   # CURSOR & CONTIG SETUP 
    cursor_chr, cursor_pos = (None, None)
    if last_cursor:
        cursor_chr, cursor_pos = decode_cursor(last_cursor)

    # Get a sorted list of chrs from Tabix index
    all_contigs = sorted(list(tabix.contigs), key=numerical_sort_key)

    # If we have a cursor, it is our absolute source of truth
    if last_cursor:
        start_chr, start_pos = cursor_chr, cursor_pos
    else:
        # Only use genomic filters if this is a fresh search (no cursor)
        start_chr = chr if chr else all_contigs[0]
        start_pos = start if start is not None else 0
    try:
        start_index = all_contigs.index(start_chr)
    except ValueError:
        start_index = 0

    next_cursor = None
    seen_header = False
    count = 0
    header_line = "Chrom\tStart\tEnd\tID\tMotif\tMotif_size\tSampleID\tSampleIdx\tGT\tSequences\tRead_support\tDecomp_seq\tDecomp_info\tUnique_motifs\tMean_meth\tMeth_tag\tLPM\tPathogenicity\tInheritance\tAllelePathogenicity\n"
    collected = [header_line]
    # Only append header line on initial page load (when no cursor exists)
    #if not last_cursor:
     #  collected.append(header_line)

    # Construct custom_cutoffs dictionary if any limit is provided
    custom_cutoffs = {}
    if benign_max is not None: custom_cutoffs["benign_max"] = benign_max
    if inter_min is not None: custom_cutoffs["inter_min"] = inter_min
    if inter_max is not None: custom_cutoffs["inter_max"] = inter_max
    if path_min is not None: custom_cutoffs["path_min"] = path_min

    if not custom_cutoffs:
        custom_cutoffs = None

    # MULTI-CHROMOSOME STREAMING LOOP 
    # This loop allows to jump to the next chr at the end of current chr
    for i in range(start_index, len(all_contigs)):
        current_iter_chr = all_contigs[i]
        
        if current_iter_chr == start_chr:
            iter_start = start_pos
        else:
            iter_start = 0
        
        # If the user locked a specific 'chr', and we've finished it, stop looking at others
        if chr and current_iter_chr != chr:
            break

        # DEBUG: verify the handoff in logs
        # print(f"[BACKEND] Handoff Check: {current_iter_chr} starting at {iter_start}")

        for raw_line in visuamitra_data_extract_stream(
            working_vcf_path, 
            chr=current_iter_chr, 
            start_coord=iter_start, 
            end_coord=end if (chr and current_iter_chr == chr) else None,
            samples_index=sample_indices,
            include_header=False,
            custom_cutoffs=custom_cutoffs
        ):
            if isinstance(raw_line, bytes):
                raw_line = raw_line.decode("utf-8")
            if not raw_line.strip():
                continue

            # Metadata/Header Handling
            if raw_line.startswith("#") or raw_line.startswith("Chrom"):
                # Only send these on the very first request (no cursor)
                if not last_cursor and not seen_header:
                    collected.append(raw_line)
                    if raw_line.startswith("Chrom"):
                        seen_header = True
                continue

            parts = raw_line.split("\t")
            if len(parts) < 2: continue
                   
            row_chr = parts[0]
            try:
                row_pos = int(parts[1])
            except:
                continue

            if cursor_chr:
                # If we are still on the same chromosome as the cursor
                if row_chr == cursor_chr:
                    if row_pos <= cursor_pos:
                        continue # Skip rows already seen
                    
                else:
                    # We have moved to a NEW chromosome entirely
                    cursor_chr = None
                    cursor_pos = None

            collected.append(raw_line)
            count += 1

            # If we've reached the page limit, set the cursor and STOP EVERYTHING
            if count >= page_size:
                next_cursor = encode_cursor(row_chr, row_pos)
                break           

        # Break outer chromosome loop if we have enough data for a page
        if next_cursor:
            break

    def stream_rows():
        for row in collected:
            yield row

    headers = {}
    if next_cursor:
        headers["X-Next-Cursor"] = next_cursor

    return StreamingResponse(
        stream_rows(),
        media_type="text/tab-separated-values",
        headers=headers,
    )