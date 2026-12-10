#!/usr/bin/env python
from collections import Counter
from bitarray import bitarray
import warnings
import pysam, sys
import regex as re

divisor_dict = {2:[1], 3:[1], 4:[1,2], 5:[1], 6:[1,2,3], 7:[1], 8:[1,2,4], 9:[1,3], 10:[1,2,5]}
decode64_dict = {'A': 0.0, 'B': 1.56, 'C': 3.12, 'D': 4.69, 'E': 6.25, 'F': 7.81, 'G': 9.38, 'H': 10.94, 'I': 12.5, 'J': 14.06,
 'K': 15.62, 'L': 17.19, 'M': 18.75, 'N': 20.31, 'O': 21.88, 'P': 23.44, 'Q': 25.0, 'R': 26.56, 'S': 28.12, 'T': 29.69, 'U': 31.25,
 'V': 32.81, 'W': 34.38, 'X': 35.94, 'Y': 37.5, 'Z': 39.06, 'a': 40.62, 'b': 42.19, 'c': 43.75, 'd': 45.31, 'e': 46.88, 'f': 48.44,
 'g': 50.0, 'h': 51.56, 'i': 53.12, 'j': 54.69, 'k': 56.25, 'l': 57.81, 'm': 59.38, 'n': 60.94, 'o': 62.5, 'p': 64.06, 'q': 65.62,
 'r': 67.19, 's': 68.75, 't': 70.31, 'u': 71.88, 'v': 73.44, 'w': 75.0, 'x': 76.56, 'y': 78.12, 'z': 79.69, '0': 81.25, '1': 82.81,
 '2': 84.38, '3': 85.94, '4': 87.5, '5': 89.06, '6': 90.62, '7': 92.19, '8': 93.75, '9': 95.31, '+': 96.88, '/': 100.0, '-':-1, '*':-2, '.':-2}

threshold_tbx = pysam.TabixFile("../assets/visuamitra_strchive_threshold_with_inheritance.bed.gz")
health_states = ["Unknown", "Benign", "Intermediate", "Pathogenic"]
length_range = [1, 2, 3]
motif_range = [1, 2, 3]

cyclic_motif_registry = {}
 
def motif_decomp_pos(dseq, MOTIF):

    dseq = dseq.split('-')
    motif_order = []
    unique_motif = set()
    length_order = []
    for i in dseq:
        if '(' in i:
            end_idx = i.index(')')
            tmp_motif = i[1:end_idx]
            #if tmp_motif != MOTIF:
                #tmp_motif = get_canonical_motif(tmp_motif, MOTIF)
            #else:
                #print('*********', tmp_motif)
            tmp_motif = get_canonical_motif(tmp_motif, MOTIF)
            motif_order.append(tmp_motif)
            unique_motif.add(tmp_motif)
            length_order.append(int(i[end_idx+1:]) * len(tmp_motif))
        else:
            motif_order.append(i)
            length_order.append(len(i))
    return [motif_order, unique_motif, length_order]

def cg_pos(seq):
    start_positions = [m.start() for m in re.finditer("CG", seq, overlapped=False)]
    return start_positions

def is_valid_repeat_block(s):

    if not s.startswith('('):
        return False
    if ')' not in s:
        return False
    close = s.find(')')
    if close <= 1:
        return False
    return s[close+1:].isdigit()


def get_repeat_components(s):

    close = s.index(')')
    motif = s[1:close]
    count = int(s[close+1:])
    return motif, count

def get_cyclic_variants(motif):
    n = len(motif)
    return [motif[i:] + motif[:i] for i in range(n)]

def get_canonical_motif(motif, r_motif=None):
    motif_list = get_cyclic_variants(motif)
    if r_motif and r_motif in motif_list:
        return r_motif 
    else:
        return min(motif_list)

def register_and_get_motif(motif):
    if not motif or len(motif) == 0:
        return motif
    
    canonical = get_canonical_motif(motif)
    
    if canonical not in cyclic_motif_registry:
        cyclic_motif_registry[canonical] = motif
        return motif
    else:
        return cyclic_motif_registry[canonical]


def convert_to_bitset(seq):
    lbit = {'A': '0', 'C': '0', 'G': '1', 'T': '1', 'N': '1'}
    rbit = {'A': '0', 'C': '1', 'G': '0', 'T': '1', 'N': '1'}
    
    lbitseq = bitarray()
    rbitseq = bitarray()
    
    for s in seq:
        lbitseq.extend(lbit.get(s, '1'))
        rbitseq.extend(rbit.get(s, '1'))
    
    return lbitseq, rbitseq

def shift_and_match(seq):
    shift_list = []
    # best_shift = motif_length
    max_matches = 0

    shift_values = set(range(1, 11))

    for shift in sorted(shift_values):
        if shift < 1:
            continue

        lbitseq, rbitseq = convert_to_bitset(seq)

        lmatch = ~(lbitseq ^ (lbitseq >> shift))
        rmatch = ~(rbitseq ^ (rbitseq >> shift))
        match = lmatch & rmatch
        shift_list.append(match)

    return shift_list

def kmp_search_non_overlapping(text, pattern):
    def compute_lps(pattern):
        lps = [0] * len(pattern)
        length = 0
        i = 1
        while i < len(pattern):
            if pattern[i] == pattern[length]:
                length += 1
                lps[i] = length
                i += 1
            else:
                if length != 0:
                    length = lps[length - 1]
                else:
                    lps[i] = 0
                    i += 1
        return lps

    lps = compute_lps(pattern)
    result = []
    i = 0
    j = 0  

    while i < len(text):
        if pattern[j] == text[i]:
            i += 1
            j += 1

        if j == len(pattern):  
            result.append(i - j)
            j = 0  
        elif i < len(text) and pattern[j] != text[i]:
            if j != 0:
                j = lps[j - 1]
            else:
                i += 1

    return result

def get_most_frequent_motif(sequence, motif_size, motif):
    cyc_motif = get_canonical_motif(motif) if motif else None
    if len(sequence) < motif_size:  
        return sequence, None  

    repeating_units = [sequence[i:i + motif_size] for i in range(len(sequence) - motif_size + 1)]
    motif_counts = Counter(repeating_units)
    
    
    if not motif_counts:  
        return sequence, None  

    most_common = []
    for each_motif,count in motif_counts.most_common():
        if len(most_common) >=2: break
        if get_canonical_motif(each_motif) == cyc_motif:
            if motif not in most_common: most_common.append(motif)
        else:
            most_common.append(each_motif)

    primary_motif = most_common[0] if most_common else sequence
    primary_motif = register_and_get_motif(primary_motif)
    secondary_motif = most_common[1] if len(most_common) > 1 else None

    return primary_motif, secondary_motif
    

def max_match(shift_list, gap_regions, motif_size):
    gap_wise_shift = []
    
    for start, end in gap_regions:
        gap_length = end - start
        
        candidate_shifts = []
        
        for idx, shift_pattern in enumerate(shift_list):
            if not shift_pattern.any():
                continue
                
            shift_value = idx + 1
            
            if shift_value * 2 > gap_length:  
                continue
                
            sub_pattern = shift_pattern[start:end]
            if len(sub_pattern) == 0:
                continue
            
            total_matches = sub_pattern.count()
            
            pattern_str = sub_pattern.to01()
            max_consecutive = max(len(run) for run in pattern_str.split('0')) if '1' in pattern_str else 0
            ideal_consecutive = max_consecutive + shift_value
            
            candidate_shifts.append((shift_value, ideal_consecutive, total_matches))
        
        candidate_shifts.sort(key=lambda x: x[1], reverse=True)
        
        best_shift = -1
               
        for shift_value, ideal_consecutive, total_matches in candidate_shifts:
            if ( ideal_consecutive / shift_value) >= 2.0:
                best_shift = shift_value
                break
        
        gap_wise_shift.append(best_shift)
    
    return gap_wise_shift
    
slide_threshold = {1:1, 2:2, 3:3, 4:4, 5:5, 6:6, 7:7, 8:8, 9:9, 10:10}
def window_scan(shift_list, motif_size, sequence, sequential_decomp, sequential_part, overall_boundary, current_gap):
    shift_seq = shift_list[motif_size-1]

    slide_size = slide_threshold.get(motif_size, 8)
    
    i=current_gap[0]
    start = i; end = current_gap[1]
    start_track = start
    initial = True
    while i<(current_gap[1]-slide_size + 1):
        words = shift_seq[i:i+slide_size]

        if (words.count()/len(words)) >= 0.9:
            if initial:
                calc_start = i-motif_size if i-motif_size >= start_track else start_track
                if calc_start>-1:
                    for b in overall_boundary:
                        if not (b[0] <= calc_start < b[1]):
                            pass
                        else:
                            start = b[1]
                            break
                    else:
                        start = calc_start
                else:
                    start = i #i-motif_size if i-motif_size > -1 else i
                initial = False
            end = i+motif_size
            i+=motif_size

            continue

        else:
            i+=1
            if not initial:
                calc_end = end+motif_size
                for b in overall_boundary:
                    if (start< calc_end <= b[0]) or (calc_end > start >= b[1]):
                        pass
                    else:
                        end = b[0]
                        break
                else:
                    end = calc_end    
                if start!=end:
                    start_track = decomposer([start, end], sequence, motif_size, sequential_decomp, sequential_part, shift_list, overall_boundary)
                initial = True
    if not initial:
        calc_end = end+motif_size
        for b in overall_boundary:
            if (start< calc_end <= b[0]) or (calc_end > start >= b[1]):
                pass
            else:
                end = b[0]
                break
        else:
            end = calc_end 
        if start!=end:
            start_track = decomposer([start, end], sequence, motif_size, sequential_decomp, sequential_part, shift_list, overall_boundary)


def shift_decomp(seq, motif_size, motif, boundary, state):
    decomposed_parts = []
    count = 1  
    
    primary_motif, _ = get_most_frequent_motif(seq, motif_size, motif)
    
    positions = kmp_search_non_overlapping(seq, primary_motif)
    
    if not positions:
        return [seq], boundary


    seq = seq[positions[0] : positions[-1]+motif_size]
    
    if state:
        b1 = boundary[0]
        boundary = [b1+positions[0], b1+positions[-1]+motif_size]

        
    for i in range(1, len(positions)):
        if positions[i] == positions[i - 1] + len(primary_motif):
            count += 1
        else:
            if count > 1:
                decomposed_parts.append(f"({primary_motif}){count}")
            else:
                decomposed_parts.append(primary_motif)
            interspersed = seq[positions[i - 1] + len(primary_motif):positions[i]]
            if interspersed:
                primary_motif, secondary_motif = get_most_frequent_motif(seq, motif_size, '')
                secondary_decomp, boundary = shift_decomp(interspersed, motif_size, '', boundary, False)
                if secondary_decomp:
                    decomposed_parts.extend(secondary_decomp)

            count = 1
            
    if count > 1:
        decomposed_parts.append(f"({primary_motif}){count}")
    else:
        decomposed_parts.append(primary_motif)

    last_motif_end = positions[-1] + len(primary_motif)
    leftover_sequence = seq[last_motif_end:]
    if leftover_sequence:
        decomposed_parts.append(leftover_sequence)
    return decomposed_parts, boundary

def decomposer(tuple_bound, sequence, best_shift, sequential_decomp, sequential_part, shift_list, overall_boundary):
    processed_seq, tuple_bound = shift_decomp(sequence[tuple_bound[0]:tuple_bound[1]], best_shift, '', tuple_bound, True)
    b1 = tuple_bound[0]; b2 = tuple_bound[1]
    sequential_decomp[b1] = processed_seq
    sequential_part[b1:b2] = 0
    for id in range(len(shift_list)):
        if shift_list[id] == 0: continue
        shift_list[id][b1:b2] = 0
    overall_boundary.append(tuple_bound)
    return b2

def gap_boundaries(overall_boundary, seq_len, chunk_state):
    overall_boundary = sorted(overall_boundary)

    if chunk_state and len(overall_boundary)>=1:
        if len(overall_boundary)>1:
            chunk_boundary = overall_boundary[0][0]
            chunk_boundary_end = overall_boundary[-1][1]
        else:
            chunk_boundary = overall_boundary[0][0]
            chunk_boundary_end = seq_len
    else:
        chunk_boundary = 0
        chunk_boundary_end = seq_len
        
    last_start = overall_boundary[-1][0]
    gap_regions = []
    for id,occupied_reg in enumerate(overall_boundary):
    
        if id == 0:
            current_end = occupied_reg[1]
            if occupied_reg[0] != chunk_boundary:
                gap_regions.append([chunk_boundary, occupied_reg[0]])
            elif len(overall_boundary) == 1:
                if occupied_reg[1] <= (seq_len-1):
                    gap_regions.append([occupied_reg[1],seq_len])
                    current_end = seq_len
            
    
        else:
            if occupied_reg[0] != current_end:
                gap_regions.append([current_end, occupied_reg[0]])
            current_end = occupied_reg[1]

            
    if current_end < chunk_boundary_end:
        gap_regions.append([current_end, chunk_boundary_end])

    return gap_regions

def motif_decomposition(sequence, motif_size):

    global cyclic_motif_registry
    cyclic_motif_registry = {}
    

    shift_list = shift_and_match(sequence)
    overall_boundary = []
    sequential_decomp = {}
    sequential_part = bitarray([1]*len(sequence))
    seq_len = len(sequence)
    gap_regions = [[0, seq_len]]
    rounds = 0
    while any(sequential_part):
        if rounds == 1:
            shift_list[0][:] = 0
            
        if (rounds==0) and (motif_size==1):
            gap_wise_shift = [1]
        else:
            gap_wise_shift = max_match(shift_list, gap_regions, motif_size)

        for index, best_shift in enumerate(gap_wise_shift):
            
            current_gap = gap_regions[index]
            
            if best_shift!=-1:
                previous_ovbound = overall_boundary.copy()
                window_scan(shift_list, best_shift, sequence, sequential_decomp, sequential_part, overall_boundary, current_gap)
                if previous_ovbound == overall_boundary:
 
                    c1 = current_gap[0]; c2 = current_gap[1]
                    covered_chunks = [i for i in overall_boundary if (i[0]>=c1 and i[1]<=c2) or ((i[1]==c1) or (i[0]==c2))]

                    if covered_chunks == []:
                        sequential_part[c1 : c2] = 0
                        sequential_decomp[c1] = [sequence[c1 : c2]]
                        overall_boundary.append([c1,c2])
                        continue

                    gap_in_chunks = gap_boundaries(covered_chunks, c2, True)
                    if not gap_in_chunks:
                        if (c1 == 0) or (c2 == seq_len):
                            gap_in_chunks = [current_gap]

                    for each_gap in gap_in_chunks:
                        sequential_part[each_gap[0] : each_gap[1]] = 0
                        for shift_id in range(len(shift_list)):
                            shift_list[shift_id][each_gap[0] : each_gap[1]] = 0
                        sequential_decomp[each_gap[0]] = [sequence[each_gap[0] : each_gap[1]]]

                        overall_boundary.append([each_gap[0] , each_gap[1]])

                
            else:
                if sequence[current_gap[0] : current_gap[1]]:
                    sequential_decomp[current_gap[0]] = [sequence[current_gap[0] : current_gap[1]] ]
                sequential_part[current_gap[0] : current_gap[1]] = 0
                overall_boundary.append([current_gap[0] , current_gap[1]])

        gap_regions = gap_boundaries(overall_boundary, seq_len, False)

        rounds += 1
        if rounds >= 20 :
            warnings.warn("Max rounds reached; decomposition may be incomplete")
        
    fseq = [i for k,v in sorted(sequential_decomp.items(), key = lambda x : x[0]) for i in v]

    if len(fseq)==1:
        if '(' in fseq[0]:
            non_rep_percent = 0
        else:
            non_rep_percent=1
    else:
        fseq, non_rep_percent = refine_decomposition(fseq, motif_size, len(sequence))

    return ["-".join(fseq), non_rep_percent]

def refine_decomposition(fseq, motif_size, seq_len):

    
    new_seq_list = []
    non_repeat = 0
    
    for i in fseq:
        if '(' in i and ')' in i:  # refining only the decomposed parts
            try:
                end_point = i.index(')')
                count = int(i[end_point+1:])
                tmp_motif = i[1:end_point]
                motif_len = len(tmp_motif)
                
                if len(set(tmp_motif)) == 1:
                    new_seq_list.append(f'({tmp_motif[0]}){motif_len*count}')
                
                elif (motif_len % 2 == 0):  
                    mid_point = int(motif_len/2)
                    if tmp_motif[0: mid_point] == tmp_motif[mid_point:]:
                        check_motif = tmp_motif[0: mid_point]
                        new_seq_list.append(f'({check_motif}){count*2}')
                    else:
                        new_seq_list.append(i)
                        
                elif motif_len <= motif_size:  
                    new_seq_list.append(i)
                        
                elif (motif_len != 1) and (motif_len > motif_size) and (motif_len % motif_size == 0):
                    for div in divisor_dict.get(motif_len, [1]):
                        check_motif = tmp_motif[:div]
                        e = 0
                        pattern = "(" + check_motif + "){e<=" + str(e) + "}"
                        matches = re.finditer(pattern, tmp_motif, overlapped=False)
                        tot_rep = sum(1 for _ in matches)
                        if tot_rep * len(check_motif) == motif_len:
                            motif_count = tot_rep * count
                            new_seq_list.append(f'({check_motif}){motif_count}')
                            break
                    else:
                        new_seq_list.append(i)
                else:
                    new_seq_list.append(i)
            except (ValueError, IndexError):
                new_seq_list.append(i)
        else:

            segment = i
            decomposed_segment = []
            
            pos = 0
            while pos < len(segment):
                found_repeat = False
                
                for test_len in range(motif_size, min(6, len(segment) - pos) + 1):
                    if test_len == 0:
                        continue
                    
                    test_motif = segment[pos:pos+test_len]
                    
                    count = 1
                    next_pos = pos + test_len
                    
                    while next_pos + test_len <= len(segment) and segment[next_pos:next_pos+test_len] == test_motif:
                        count += 1
                        next_pos += test_len
                    
                    if count >= 2:
                        decomposed_segment.append(f'({test_motif}){count}')
                        pos = next_pos
                        found_repeat = True
                        break
                
                if not found_repeat:

                    remaining_len = len(segment) - pos
                    if remaining_len <= motif_size:
                        decomposed_segment.append(segment[pos:])
                        break
                    else:
                        chunk_size = min(motif_size, remaining_len)
                        decomposed_segment.append(segment[pos:pos+chunk_size])
                        pos += chunk_size
            
            if len(decomposed_segment) > 1 or (len(decomposed_segment) == 1 and '(' in decomposed_segment[0]):
                new_seq_list.extend(decomposed_segment)
            else:
                new_seq_list.append(i)
                non_repeat += len(i)

    
    dlen = len(new_seq_list) - 1
    loc = 0
    tmp_loc = 1 # different value then 'loc' to start the loop
    refined_list = []
    
    while loc < dlen:
        if tmp_loc != loc:
            current = new_seq_list[loc]
        else:
            loc += 1
            # if loc >= dlen: break
            if (loc == dlen) and current:
                refined_list.append(current)
                loc += 1
                break
        tmp_loc = loc
        next_item = new_seq_list[loc+1]

        current_state = 1 if '(' in current and ')' in current else 0
        next_state = 1 if '(' in next_item and ')' in next_item else 0
        
        if current_state == 1 and next_state == 1:
            try:
                e1 = current.index(')')
                e2 = next_item.index(')')
                tmp1 = current[1:e1]
                tmp2 = next_item[1:e2]
                
                if tmp1 == tmp2:  
                    combined_count = int(current[e1+1:]) + int(next_item[e2+1:])
                    refined_list.append(f'({tmp1}){combined_count}')
                    loc += 2
                else:
                    refined_list.append(current)
                    loc += 1
            except (ValueError, IndexError):
                refined_list.append(current)
                loc += 1
                
        elif current_state == 1 and next_state == 0:
            try:
                e1 = current.index(')')
                tmp1 = current[1:e1]
                
                if len(next_item) >= len(tmp1) and tmp1 == next_item[0:len(tmp1)]:
                    combined_count = int(current[e1+1:]) + 1
                    remaining = next_item[len(tmp1):]

                    while tmp1 == remaining[0:len(tmp1)]:
                        combined_count += 1 
                        remaining = remaining[len(tmp1):]
                        if (len(remaining)==1) and tmp1 == remaining:
                            combined_count += 1
                            remaining = ''
                            break
                    
                    refined_list.append(f'({tmp1}){combined_count}')
                    
                    if remaining:
                        current = remaining
                        loc += 1
                    else:
                        loc += 2
                        
                elif tmp1 == next_item:  
                    combined_count = int(current[e1+1:]) + 1
                    refined_list.append(f'({tmp1}){combined_count}')
                    loc += 2
                else:
                    refined_list.append(current)
                    loc += 1
                    
            except (ValueError, IndexError):
                refined_list.append(current)
                loc += 1
                
        elif current_state == 0 and next_state == 1:
            try:
                e2 = next_item.index(')')
                tmp2 = next_item[1:e2]
                
                if len(current) >= len(tmp2) and tmp2 == current[len(current)-len(tmp2):]:
                    combined_count = int(next_item[e2+1:]) + 1
                    
                    beginning = current[:len(current)-len(tmp2)]
                    if beginning:
                        refined_list.append(beginning)
                    
                    refined_list.append(f'({tmp2}){combined_count}')
                    loc += 2
                elif tmp2 == current:  
                    combined_count = int(next_item[e2+1:]) + 1
                    refined_list.append(f'({tmp2}){combined_count}')
                    loc += 2
                else:
                    refined_list.append(current)
                    loc += 1
            except (ValueError, IndexError):
                refined_list.append(current)
                loc += 1
                
        else:
            current = current + next_item

    
    if loc == dlen:
        refined_list.append(new_seq_list[loc])

    
    final_merged = []
    i = 0
    while i < len(refined_list):
        if i < len(refined_list) - 1:
            current = refined_list[i]
            next_item = refined_list[i+1]
            
            if '(' in current and ')' in current and '(' in next_item and ')' in next_item:
                try:
                    e1 = current.index(')')
                    e2 = next_item.index(')')
                    tmp1 = current[1:e1]
                    tmp2 = next_item[1:e2]
                    
                    if tmp1 == tmp2:
                        combined_count = int(current[e1+1:]) + int(next_item[e2+1:])
                        final_merged.append(f'({tmp1}){combined_count}')
                        i += 2
                        continue
                except (ValueError, IndexError):
                    pass
        
        final_merged.append(refined_list[i])
        i += 1
    
    non_repeat_len = 0
    for elem in final_merged:
        if '(' in elem and ')' in elem:
            try:
                end_point = elem.index(')')
                pass
            except ValueError:
                non_repeat_len += len(elem)
        else:
            non_repeat_len += len(elem)
    
    non_rep_percent = round((non_repeat_len / seq_len), 2) if seq_len > 0 else 0
    
    return final_merged, non_rep_percent

# --

def extract_methcutoff(file):
    try:
        hg38_chr1_len = 248956422
        t2t_chr1_len = 248387328
        vcf_obj = pysam.VariantFile(file)
        cutoff_desc = vcf_obj.header.info["MPC"].description
        total_samples = list(vcf_obj.header.samples)
        chr1_length = vcf_obj.header.contigs['chr1'].length
        if chr1_length == hg38_chr1_len:
            ref_genome = "hg38"
        elif chr1_length == t2t_chr1_len:
            ref_genome = "t2t-chm13"
        vcf_obj.close()
        return cutoff_desc, total_samples, ref_genome
    
    except (KeyError, AttributeError):
        return "Not specified", list(pysam.VariantFile(file).header.samples), "hg38"
    except Exception as e:
        return f"Error: {str(e)}", [], "hg38"

def visuamitra_data_extract_stream(file, chr=None, start_coord=None, end_coord=None, samples_index=None, include_header=True, custom_cutoffs=None):
    # Normalize Chromosome
    if chr and not str(chr).startswith('chr'):
        chr = f"chr{chr}"

    # print(f"\n[BACKEND DEBUG] Requesting: {chr}:{start_coord}-{end_coord}")

    if samples_index is None:
        samples_index = [0]

    cutoff_info, total_samples, ref_genome = extract_methcutoff(file)

    if include_header:        
        yield f"##METADATA\t{cutoff_info}\n"
        yield f"##SAMPLES\t{','.join(total_samples)}\n"
        yield f"##REF_GENOME\t{ref_genome}\n"

        header = [
            'Chrom', 'Start', 'End', 'ID', 'Motif', 'Motif_size',
            'SampleID', 'SampleIdx', 'GT',
            'Sequences', 'Read_support', 'Decomp_seq', 'Decomp_info',
            'Unique_motifs', 'Mean_meth', 'Meth_tag', 'LPM', 'Pathogenicity', 'Inheritance', 'AllelePathogenicity'
        ]
        yield "\t".join(header) + "\n"
    else:
        _, total_samples, _ = extract_methcutoff(file)

    vcf_obj = pysam.TabixFile(file)
    row_yielded_count = 0 # Initialized here to avoid NameError

    try:
        if chr not in vcf_obj.contigs:
            print(f"[BACKEND DEBUG] ERROR: Chromosome '{chr}' not in VCF index.")
            return

        # Handle Start: fallback to 0 if None
        start_val = int(start_coord) if start_coord is not None else 0
        search_start = max(0, start_val - 1)

        # Handle End: fallback to max integer if None (pysam handles this as EOF)
        if end_coord is not None:
            search_end = int(end_coord)
        else:
            search_end = 2147483647 # Max 32-bit int; pysam will just read until the last record
            # print(f"[BACKEND DEBUG] end_coord is None. Falling back to end of chromosome.")

        for i, locus_raw in enumerate(vcf_obj.fetch(chr, search_start, search_end)):
            try: 
                locus = locus_raw.strip().split('\t')
                if len(locus) < 10: continue

                info_parts = [x.split('=') for x in locus[7].split(';') if '=' in x]
                info_dict = {x[0]: x[1] for x in info_parts}

                if locus[6] not in ['PASS', '.', '0', '']:
                    continue

                CHROM, START, REF = locus[0], locus[1], locus[3]
                ALT = locus[4].split(',')
                
                # Use ID from info if column 2 is empty
                ID, END = info_dict.get('ID', locus[2]), info_dict.get('END', START)
                MOTIF = info_dict.get('MOTIF', 'NA')
                MOTIF_SIZE = len(MOTIF)
                MOTIF_DECOMP = MOTIF_SIZE <= 10
                
                if REF.islower(): REF = REF.upper()
                REF_DECOMP, _ = motif_decomposition(REF, MOTIF_SIZE) if MOTIF_DECOMP else [None, None]

                format_fields = { TAG:idx for idx,TAG in enumerate(locus[8].split(':')) }
                sample_fields = locus[9:]
                valid_indices = [idx for idx in samples_index if idx < len(sample_fields)]

                if not valid_indices: continue

                # crash?
                SAMPLE_dict = sample_collector(sample_fields, valid_indices, format_fields, ALT, MOTIF_DECOMP, REF_DECOMP, REF, MOTIF_SIZE, MOTIF, [CHROM, START, END], custom_cutoffs=custom_cutoffs)

                for s_idx in valid_indices:
                    data = SAMPLE_dict.get(s_idx)
                    if data is None: continue
                    
                    s_name_full = total_samples[s_idx] if s_idx < len(total_samples) else f"S{s_idx}"
                    s_name_clean = s_name_full

                    health_status, inheritance_val, allele_states = data[9]

                    if health_status == "NOT_TRACKED":
                        pathogenicity_val = "NOT_TRACKED"
                        inheritance_str = "NA"
                        allele_patho_str = "[]"
                    else:
                        pathogenicity_val = health_status if health_status else "NA"
                        
                        # Check for empty/nan values cleanly
                        inh_raw = str(inheritance_val).strip()
                        if inh_raw.lower() in ["nan", "none", "", "unknown"]:
                            inheritance_str = "NA"
                        else:
                            inheritance_str = inh_raw

                        # Format directly as string representation [0, 1]
                        allele_patho_str = str(allele_states) if allele_states else "[]"

                    values = [
                        CHROM, START, END, ID, MOTIF, MOTIF_SIZE,
                        s_name_clean, s_idx, data[0], 
                        data[1], data[2], data[3], data[4], 
                        data[5], data[6], data[7], data[8],
                        pathogenicity_val, inheritance_str, allele_patho_str
                    ]
                    yield "\t".join(map(str, values)) + "\n"
                    row_yielded_count += 1

            except Exception as row_err: 
                # This catches the "index out of range" for just THIS row
                print(f"[DEBUG] Skipping malformed row {i} at {locus[1] if len(locus)>1 else 'unknown'}: {row_err}")
                continue 

        # print(f"[BACKEND DEBUG] Successfully yielded {row_yielded_count} data rows.")

    except Exception as e:
        # print(f"[BACKEND DEBUG] CRASH: {str(e)}")
        import traceback
        traceback.print_exc()
    finally:
        vcf_obj.close()

def sample_collector(sample_fields, sample_index, format_fields, ALT, MOTIF_DECOMP, REF_DECOMP, REF, MOTIF_SIZE, MOTIF, coordinates, custom_cutoffs=None):
    """Logic to process specific sample columns."""
    SAMPLE_dict = {}

    for each_sidx in sample_index:
        if each_sidx >= len(sample_fields):
            SAMPLE_dict[each_sidx] = ['./.', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA']
            continue

        SAMPLE = sample_fields[each_sidx].split(':')
        
        # Safe GT Fetch
        gt_idx = format_fields.get('GT')
        if gt_idx is None or gt_idx >= len(SAMPLE):
            SAMPLE_dict[each_sidx] = ['./.', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA']
            continue
            
        gt_value = SAMPLE[gt_idx]

        if gt_value in ['.', './.', '.|.']:
            SAMPLE_dict[each_sidx] = ['./.', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA', 'NA']
            continue

        # Extract Genotype Indices
        sep = '/' if '/' in gt_value else '|'
        try:
            gt_indices = [int(i) for i in gt_value.split(sep) if i != '.']
            if not gt_indices:
                gt_indices = [0]
        except ValueError:
            gt_indices = [0]

        # Extract Copy Number
        cn_idx = format_fields.get('CN')
        CN = [int(i) for i in SAMPLE[cn_idx].split(',')] if (cn_idx is not None and cn_idx < len(SAMPLE)) else []

        # Gather sequences for ALL parsed alleles dynamically
        # complete_seqs starts with REF (index 0) followed by every allele matched in gt_indices
        complete_seqs = [REF]
        for val in gt_indices:
            seq_val = REF if val == 0 else (ALT[val - 1] if (val - 1) < len(ALT) else REF)
            complete_seqs.append(seq_val)

        # Dynamic Tag Fetching with Bound Safety Checks
        ma_idx = format_fields.get('MA')
        MM = [float(i) if i != '.' else 'NA' for i in SAMPLE[ma_idx].split(',')] if (ma_idx is not None and ma_idx < len(SAMPLE)) else 'NA'

        sd_idx = format_fields.get('SD')
        SD = [int(i) if i != '.' else 0 for i in SAMPLE[sd_idx].split(',')] if (sd_idx is not None and sd_idx < len(SAMPLE)) else []

        ds_idx = format_fields.get('DS')
        DS_raw = SAMPLE[ds_idx].split(',') if (ds_idx is not None and ds_idx < len(SAMPLE)) else ['.']
        CREATE_DECOMP = ('.' in DS_raw) and MOTIF_DECOMP

        # Extract and pair Decompositions dynamically for all multi-allelic variants
        DS = []
        for idx, val in enumerate(gt_indices):
            if val == 0:
                DS.append(REF_DECOMP)
            else:
                if CREATE_DECOMP:
                    dseq, _ = motif_decomposition(complete_seqs[idx + 1], MOTIF_SIZE)
                    DS.append(dseq)
                else:
                    alt_idx = idx 
                    d_val = DS_raw[alt_idx] if alt_idx < len(DS_raw) else (DS_raw[0] if DS_raw else "NA")
                    DS.append(d_val)
        complete_DS = [REF_DECOMP] + DS

        # Decode Methylation dynamically matching total count of alleles
        mv_idx = format_fields.get('MV')
        if mv_idx is not None and mv_idx < len(SAMPLE) and SAMPLE[mv_idx] not in ['.', '.,.']:
            decoded_MV = []
            mv_tags = SAMPLE[mv_idx].split(',')

            for idx, val in enumerate(gt_indices):
                current_seq = complete_seqs[idx + 1]
                cpg_positions = cg_pos(current_seq)

                alt_idx = idx
                if alt_idx < len(mv_tags):
                    tag = mv_tags[alt_idx]
                    numerical_levels = [decode64_dict.get(i, 0.0) for i in tag]

                    if len(numerical_levels) < len(cpg_positions):
                        numerical_levels += [0.0] * (len(cpg_positions) - len(numerical_levels))
                    elif len(numerical_levels) > len(cpg_positions):
                        numerical_levels = numerical_levels[:len(cpg_positions)]

                    decoded_MV.append([cpg_positions, numerical_levels])
                else:
                    decoded_MV.append([cpg_positions, [0.0] * len(cpg_positions)])
        else:
            decoded_MV = 'NA'

        # Accumulate motif lengths and structures dynamically for all 9 lanes
        DS_info = []
        motif_set = set()
        for i in complete_DS:
            if i is not None and i != "NA":
                motif_order, unique_motif, length_order = motif_decomp_pos(i, MOTIF)
                DS_info.append([motif_order, length_order])
                motif_set |= unique_motif
            else:
                DS_info.append([None, None])

        motif_set = list(motif_set)

        # Dynamically map out LPM string components 
        lpm_idx = format_fields.get('LPM')
        lpm_list = []
        try:
            if lpm_idx is not None and lpm_idx < len(SAMPLE):
                lpm_fields = SAMPLE[lpm_idx].split(',')
                for idx, val in enumerate(gt_indices):
                    if val == 0:
                        lpm_list.append("NA")
                    else:
                        alt_idx = idx
                        if alt_idx < len(lpm_fields) and lpm_fields[alt_idx] != '.':
                            lpm_list.append(lpm_fields[alt_idx])
                        else:
                            lpm_list.append("NA")
            else:
                lpm_list = ["NA"] * len(gt_indices)
        except (ValueError, IndexError):
            lpm_list = ["NA"] * len(gt_indices)

        lpm_counts_str = ":".join(lpm_list)

        subject_status = []
        for lidx, each_lpm in enumerate(lpm_list):
            if each_lpm == "NA":
                cn_val = CN[lidx] if lidx < len(CN) else 0
                subject_status.append((MOTIF, cn_val))
            else:
                motif_and_copy = each_lpm.split('-')
                m_name = motif_and_copy[0]
                cn_val = int(motif_and_copy[1]) if len(motif_and_copy) > 1 else (CN[lidx] if lidx < len(CN) else 0)
                subject_status.append((m_name, cn_val))

        Subject_health = pathogenicity_check(coordinates, subject_status, custom_cutoffs=custom_cutoffs)

        SAMPLE_dict[each_sidx] = [gt_value, complete_seqs, SD, complete_DS, DS_info, motif_set, MM, decoded_MV, lpm_counts_str, Subject_health]

    return SAMPLE_dict

def pathogenicity_check(coordinates, subject_status, custom_cutoffs=None): 
    # State Mapping: 0=Benign, 1=Intermediate, 2=Pathogenic, 3=Unknown
    health_states = {0: "Benign", 1: "Intermediate", 2: "Pathogenic", 3: "Unknown"}

    vcf_chrom = coordinates[0]
    vcf_start = int(coordinates[1])
    vcf_end = int(coordinates[2])

    patho_row = []
    match_found = False

    try:
        records = list(threshold_tbx.fetch(vcf_chrom, vcf_start, vcf_end))        
        for row in records:
            row_parts = row.split("\t")
            db_start = int(row_parts[1])
            db_end = int(row_parts[2])

            overlap_start = max(vcf_start, db_start)
            overlap_end = min(vcf_end, db_end)

            if overlap_start < overlap_end:
                patho_row = row_parts
                match_found = True
                break
    except Exception as e:
        print(f"[TABIX CRASH] Failed to read from threshold_tbx index: {str(e)}")

    if not match_found or len(patho_row) < 16:
        return "NOT_TRACKED", "NA", []

    disease_id = patho_row[5]
    pathogenic_ranges = [int(i) if i != 'NA' else -1 for i in patho_row[6:12]]

    # Parse BED columns: Col 12 = single_motif | Col 13 = benign_motif | Col 14 = pathogenic_motif
    single_motif_raw = patho_row[12].strip() if len(patho_row) > 12 else "NA"
    benign_motif_raw = patho_row[13].strip() if len(patho_row) > 13 else "NA"
    patho_motif_raw  = patho_row[14].strip() if len(patho_row) > 14 else "NA"

    parse_set = lambda s: {m.strip().upper() for m in s.split(',')} if s and s != 'NA' else set()

    single_motifs = parse_set(single_motif_raw)
    benign_motifs = parse_set(benign_motif_raw)
    pathogenic_motifs_col = parse_set(patho_motif_raw)

    # Determine Effective Pathogenic Motifs
    if single_motif_raw != 'NA' and single_motifs:
        effective_pathogenic_motifs = single_motifs
    else:
        effective_pathogenic_motifs = pathogenic_motifs_col

    # Combine ALL known registered motifs for this locus to detect off-target variants
    all_registered_locus_motifs = single_motifs | benign_motifs | pathogenic_motifs_col

    Pathogenic_state = patho_row[15] if len(patho_row) > 15 else "NA"
    inheritance_mode = patho_row[16] if len(patho_row) > 16 else "NA"

    # Default cutoffs from BED record
    benign_min, benign_max = pathogenic_ranges[0], pathogenic_ranges[1]
    inter_min, inter_max   = pathogenic_ranges[2], pathogenic_ranges[3]
    path_min, path_max     = pathogenic_ranges[4], pathogenic_ranges[5]

    # Override with custom user cutoffs if provided
    if custom_cutoffs and isinstance(custom_cutoffs, dict):
        benign_max = custom_cutoffs.get("benign_max", benign_max)
        inter_min  = custom_cutoffs.get("inter_min", inter_min)
        inter_max  = custom_cutoffs.get("inter_max", inter_max)
        path_min   = custom_cutoffs.get("path_min", path_min)

    # Contraction locus when benign cutoff > pathogenic cutoff (e.g., HMNR7_VWA1: benign_max=2, path_min=1)
    is_contraction = (benign_max != -1 and path_min != -1 and benign_max > path_min)

    # 1. EVALUATE INDIVIDUAL ALLELE STATES
    Allele_states = []

    for each_allele in subject_status:
        subject_motif = str(each_allele[0]).strip().upper()
        subject_copy  = each_allele[1]

        canonical_sub_motif = get_canonical_motif(subject_motif)

        # Check explicit membership
        is_explicitly_benign = (
            subject_motif in benign_motifs or 
            canonical_sub_motif in benign_motifs
        )

        is_pathogenic_motif_match = (
            "ALL" in effective_pathogenic_motifs or
            subject_motif in effective_pathogenic_motifs or
            canonical_sub_motif in effective_pathogenic_motifs
        )

        is_registered_motif = (
            "ALL" in all_registered_locus_motifs or
            subject_motif in all_registered_locus_motifs or
            canonical_sub_motif in all_registered_locus_motifs
        )

        # EVALUATION LOGIC MATRIX
        if is_explicitly_benign:
            allele_state = 0  # Benign
        elif is_pathogenic_motif_match:
            if is_contraction:
                if path_min != -1 and subject_copy <= path_min:
                    allele_state = 2  # Pathogenic (contracted)
                elif inter_min != -1 and inter_max != -1 and (min(inter_min, inter_max) <= subject_copy <= max(inter_min, inter_max)):
                    allele_state = 1  # Intermediate
                elif benign_max != -1 and subject_copy >= benign_max:
                    allele_state = 0  # Benign (non-contracted)
                else:
                    allele_state = 0
            else:
                if path_min != -1 and subject_copy >= path_min:
                    allele_state = 2  # Pathogenic (expanded)
                elif inter_min != -1 and inter_max != -1 and (inter_min <= subject_copy <= inter_max):
                    allele_state = 1  # Intermediate
                elif benign_max != -1 and subject_copy <= benign_max:
                    allele_state = 0  # Benign
                else:
                    allele_state = 0  # Default benign length fallback
        elif not is_registered_motif:
            # Motif not found in single_motif, benign_motif, or pathogenic_motif
            allele_state = 3  # Unknown
        else:
            allele_state = 0  # Benign fallback

        Allele_states.append(allele_state)

    if not Allele_states:
        return "NOT_TRACKED", inheritance_mode, []

    # 2. EVALUATE OVERALL SAMPLE-SPECIFIC TAG
    allele_state_set = set(Allele_states)
    
    is_dominant = (
        "DOMINANT" in Pathogenic_state.upper() or 
        "AD" in inheritance_mode.upper() or 
        "XLD" in inheritance_mode.upper()
    )

    if is_dominant:
        # Dominant: Highest priority allele severity determines sample status
        # Severity priority: Pathogenic (2) > Intermediate (1) > Unknown (3) > Benign (0)
        severity_priority = {2: 4, 1: 3, 3: 2, 0: 1}
        top_allele = max(Allele_states, key=lambda s: severity_priority.get(s, 0))
        Subject_health = health_states.get(top_allele, "Benign")
    else: 
        # Recessive
        if len(allele_state_set) == 1:
            Subject_health = health_states.get(Allele_states[0], "Benign")
        elif 0 in allele_state_set: 
            # One benign allele in recessive keeps overall sample Benign
            Subject_health = "Benign"
        elif 3 in allele_state_set and 2 not in allele_state_set:
            Subject_health = "Unknown"
        else:
            Subject_health = health_states.get(min(Allele_states), "Benign")

    return (Subject_health, inheritance_mode, Allele_states)

import functools

def extract_locus_overview_summary(
    vcf_path: str,
    chr_name: str,
    start_coord: int,
    end_coord: int,
    custom_cutoffs: dict = None
) -> dict:
    """
    Lightweight, high-speed extractor for Overview tab.
    Extracts summary statistics without heavy decomposition tracks.
    """
    if chr_name and not str(chr_name).startswith('chr'):
        chr_name = f"chr{chr_name}"

    try:
        vcf_obj = pysam.TabixFile(vcf_path)
    except Exception as e:
        return {"error": f"Failed to open VCF index: {str(e)}"}

    if chr_name not in set(vcf_obj.contigs):
        vcf_obj.close()
        return {"error": f"Chromosome {chr_name} not in VCF"}

    search_start = max(0, int(start_coord) - 1)
    search_end = int(end_coord)

    locus_row = None
    try:
        for record in vcf_obj.fetch(chr_name, search_start, search_end):
            parts = record.strip().split('\t')
            if len(parts) >= 10 and parts[0] == chr_name and int(parts[1]) == start_coord:
                locus_row = parts
                break
    finally:
        vcf_obj.close()

    if not locus_row:
        return {"error": "Locus not found at coordinates"}

    # Defensive tuple handling for extract_methcutoff
    res = extract_methcutoff(vcf_path)
    total_samples = res[1] if (isinstance(res, (tuple, list)) and len(res) > 1) else []

    # FIX: Use split('=', 1) to limit split count to max 1 (prevents unpacking crash when '=' is in INFO values)
    info_dict = {}
    for x in locus_row[7].split(';'):
        if '=' in x:
            k, v = x.split('=', 1)
            info_dict[k] = v

    CHROM, START, REF = locus_row[0], locus_row[1], locus_row[3]
    ALT = locus_row[4].split(',')
    END = info_dict.get('END', START)
    MOTIF = info_dict.get('MOTIF', 'NA')
    MOTIF_SIZE = len(MOTIF)

    format_fields = {TAG: idx for idx, TAG in enumerate(locus_row[8].split(':'))}
    sample_fields = locus_row[9:]
    all_sample_indices = list(range(len(sample_fields)))

    # Collect sample metrics
    SAMPLE_dict = sample_collector(
        sample_fields, all_sample_indices, format_fields, ALT, 
        False, None, REF, MOTIF_SIZE, MOTIF, [CHROM, START, END], 
        custom_cutoffs=custom_cutoffs
    )

    extracted_samples = {}

    for s_idx in all_sample_indices:
        data = SAMPLE_dict.get(s_idx)
        if data is None:
            continue

        s_name = total_samples[s_idx] if s_idx < len(total_samples) else f"S{s_idx}"
        
        # FIX: Safely unpack Subject_health tuple
        health_info = data[9] if len(data) > 9 else ("NA", "NA", [])
        if isinstance(health_info, (list, tuple)):
            health_status = health_info[0] if len(health_info) > 0 else "NA"
            inheritance_val = health_info[1] if len(health_info) > 1 else "NA"
            allele_states = health_info[2] if len(health_info) > 2 else []
        else:
            health_status, inheritance_val, allele_states = "NA", "NA", []

        # Extract sequence lengths
        seqs = data[1] if isinstance(data[1], list) else []
        allele_len_1 = len(seqs[1]) if len(seqs) > 1 else 0
        allele_len_2 = len(seqs[2]) if len(seqs) > 2 else 0

        extracted_samples[s_name] = {
            "SampleID": s_name,
            "SampleIdx": s_idx,
            "GT": data[0],
            "alleleLen1": allele_len_1,
            "alleleLen2": allele_len_2,
            "Mean_meth": data[6],
            "LPM": data[8],
            "Pathogenicity": health_status if health_status else "NA",
            "Inheritance": str(inheritance_val) if inheritance_val else "NA",
            "AllelePathogenicity": allele_states if allele_states else []
        }

    return {
        "Chrom": CHROM,
        "Start": START,
        "End": END,
        "Motif": MOTIF,
        "samples": extracted_samples
    }

# IN-MEMORY LRU CACHE
@functools.lru_cache(maxsize=1024)
def get_cached_overview_summary(
    vcf_path: str,
    chr_name: str,
    start_coord: int,
    end_coord: int,
    cutoffs_tuple: tuple = None
) -> dict:
    """
    Caches processed overview summaries in RAM.
    Repeated views of the same locus resolve in <1ms.
    """
    custom_cutoffs = dict(cutoffs_tuple) if cutoffs_tuple else None
    return extract_locus_overview_summary(vcf_path, chr_name, start_coord, end_coord, custom_cutoffs)